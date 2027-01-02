import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export async function POST(req: NextRequest) {
  const { priceId, productId } = await req.json()

  if (!priceId || !productId) {
    return NextResponse.json({ error: 'Données manquantes' }, { status: 400 })
  }

  const isSubscription = priceId === process.env.STRIPE_PRICE_SUBSCRIPTION
  const productionHost = process.env.VERCEL_ENV === 'production'
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL
    : undefined
  const siteUrl = productionHost ? `https://${productionHost}` : process.env.NEXT_PUBLIC_SITE_URL

  const session = await stripe.checkout.sessions.create({
    client_reference_id: randomUUID(),
    payment_method_types: ['card'],
    line_items: [{ price: priceId, quantity: 1 }],
    mode: isSubscription ? 'subscription' : 'payment',
    success_url: `${siteUrl}/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/`,
    metadata: { product_id: productId },
  })

  return NextResponse.json({ url: session.url })
}
