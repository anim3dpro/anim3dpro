import { NextResponse } from 'next/server'
import Stripe from 'stripe'

type CheckoutProduct = {
  mode: 'payment' | 'subscription'
  licenseType: 'lifetime' | 'subscription'
  name: string
}

const products = new Map<string, CheckoutProduct>([
  ['maya-rig-v1', { mode: 'payment', licenseType: 'lifetime', name: 'Maya Rig v1' }],
  ['maya-rig-subscription', { mode: 'subscription', licenseType: 'subscription', name: 'Maya Rig' }],
])

export async function POST(request: Request) {
  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    return NextResponse.json({ error: 'Signature Stripe manquante' }, { status: 400 })
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!webhookSecret) {
    return NextResponse.json({ error: 'Webhook Stripe indisponible' }, { status: 503 })
  }

  let event: Stripe.Event
  try {
    event = Stripe.webhooks.constructEvent(await request.text(), signature, webhookSecret)
  } catch {
    return NextResponse.json({ error: 'Webhook Stripe invalide' }, { status: 400 })
  }

  if (event.type !== 'checkout.session.completed') {
    return NextResponse.json({ received: true })
  }

  const session = event.data.object
  const productId = session.metadata?.product_id ?? ''
  const product = products.get(productId)
  const email = session.customer_details?.email ?? session.customer_email
  const paid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required'
  if (!product || session.mode !== product.mode || !email || !paid) {
    return NextResponse.json({ received: true, ignored: true })
  }

  const apiKey = process.env.STRIPE_SECRET_KEY ?? ''
  const keyMode = /^(sk|rk)_(live|test)_/.exec(apiKey)?.[2]
  if (!keyMode || (event.livemode && keyMode !== 'live')) {
    return NextResponse.json({ error: 'Mode Stripe indisponible' }, { status: 503 })
  }
  if ((!event.livemode && keyMode === 'live') || session.livemode !== event.livemode) {
    return NextResponse.json({ received: true, ignored: true })
  }

  let license: { key: string } | null
  try {
    const { createCheckoutLicense } = await import('@/lib/licenses')
    const subscriptionId = typeof session.subscription === 'string'
      ? session.subscription
      : session.subscription?.id
    license = await createCheckoutLicense(session.id, {
      email,
      type: product.licenseType,
      product_id: productId,
      stripe_subscription_id: subscriptionId,
    })
  } catch {
    console.error('Échec de création de licence Stripe', { checkoutId: session.id })
    return NextResponse.json({ error: 'Création de licence indisponible' }, { status: 503 })
  }

  if (!license) {
    return NextResponse.json({ received: true, replayed: true })
  }

  if (event.livemode) {
    try {
      const { sendLicenseEmail } = await import('@/lib/emails')
      await sendLicenseEmail({
        email,
        licenseKey: license.key,
        productName: product.name,
        licenseType: product.licenseType,
      })
    } catch {
      console.error('Échec de notification de licence Stripe', { checkoutId: session.id })
    }
  }

  return NextResponse.json({ received: true, replayed: false })
}
