import Stripe from "stripe";

/**
 * Lazy Stripe client.
 *
 * The client is deliberately NOT created at module load. During `next build`,
 * Next.js statically "collects page data" and imports route modules (including
 * /api/payments/stripe). If the build environment has no `STRIPE_SECRET_KEY`
 * (CI, previews, or a fresh local checkout), eagerly constructing Stripe throws
 * "Neither apiKey nor config.authenticator provided" and fails the entire build.
 *
 * Construction is deferred to first use: the build stays green without a key,
 * and a clear error is raised only when a payment endpoint is actually hit at
 * runtime without Stripe configured.
 */
function getStripeClient(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error(
      "STRIPE_SECRET_KEY is not configured. Add it to your environment (.env) to enable Stripe payments."
    );
  }
  return new Stripe(key, {
    apiVersion: "2025-02-24.acacia" as any,
    typescript: true,
  });
}

let cachedStripe: Stripe | null = null;

/**
 * Proxy that lazily resolves to the real Stripe client on first property
 * access, so existing `stripe.paymentIntents.*` / `stripe.webhooks.*` call
 * sites keep working unchanged while construction is deferred.
 */
export const stripe = new Proxy({} as Stripe, {
  get(_target, prop, receiver) {
    if (!cachedStripe) cachedStripe = getStripeClient();
    const value = Reflect.get(cachedStripe, prop, cachedStripe);
    // Bind methods so standalone access keeps the right `this`.
    return typeof value === "function" ? value.bind(cachedStripe) : value;
  },
}) as Stripe;

export async function createPaymentIntent(
  amount: number,
  currency: string = "usd",
  metadata: Record<string, string> = {}
) {
  return stripe.paymentIntents.create({
    amount: Math.round(amount * 100), // Convert to cents
    currency,
    metadata,
    automatic_payment_methods: {
      enabled: true,
    },
  });
}

export async function retrievePaymentIntent(id: string) {
  return stripe.paymentIntents.retrieve(id);
}

export function constructWebhookEvent(
  payload: string,
  signature: string
) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw new Error(
      "STRIPE_WEBHOOK_SECRET is not configured. Add it to your environment (.env) to verify Stripe webhooks."
    );
  }
  return stripe.webhooks.constructEvent(payload, signature, webhookSecret);
}
