import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { lifetimePrice } from '@/lib/lifetime-price'

const stripeKey = process.env.STRIPE_SECRET_KEY!
const stripe = new Stripe(stripeKey)

export async function POST(req: NextRequest) {
  const { priceId, productId } = await req.json()
  const sandboxLifetime = productId === lifetimePrice.productId && /^(sk|rk)_test_/.test(stripeKey)

  if (!productId || (!priceId && !sandboxLifetime)) {
    return NextResponse.json({ error: 'Données manquantes' }, { status: 400 })
  }

  let checkoutPriceId = priceId
  if (sandboxLifetime) {
    const { data: [price] } = await stripe.prices.list({
      active: true,
      lookup_keys: [lifetimePrice.sandboxLookupKey],
      limit: 1,
    })
    if (!price || price.livemode || price.type !== 'one_time'
      || price.currency !== lifetimePrice.currency || price.unit_amount !== lifetimePrice.amountInCents) {
      return NextResponse.json({ error: 'Tarif Lifetime sandbox indisponible' }, { status: 503 })
    }
    checkoutPriceId = price.id
  }

  const isSubscription = !sandboxLifetime && checkoutPriceId === process.env.STRIPE_PRICE_SUBSCRIPTION
  const productionHost = process.env.VERCEL_ENV === 'production'
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL
    : undefined
  const siteUrl = productionHost ? `https://${productionHost}` : process.env.NEXT_PUBLIC_SITE_URL

  const session = await stripe.checkout.sessions.create({
    client_reference_id: randomUUID(),
    payment_method_types: ['card'],
    line_items: [{ price: checkoutPriceId, quantity: 1 }],
    mode: isSubscription ? 'subscription' : 'payment',
    success_url: `${siteUrl}/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/`,
    metadata: { product_id: productId },
  })

  return NextResponse.json({ url: session.url })
}
