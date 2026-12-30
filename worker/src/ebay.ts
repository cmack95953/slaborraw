interface EbayEnv {
  SLABORRAW_KV?: KVNamespace
  EBAY_CLIENT_ID?: string
  EBAY_CLIENT_SECRET?: string
  EBAY_RU_NAME?: string
  EBAY_ENV?: string
}

interface TokenRecord {
  refreshToken: string
  accessToken: string
  expiresAt: number
}

export interface EbayListingInput {
  sku: string
  title: string
  description: string
  price: number
  quantity: number
  categoryId: string
  imageDataUrls: string[]
  aspects: Record<string, string[]>
  condition: 'USED_VERY_GOOD' | 'LIKE_NEW'
  conditionDescriptors: Array<{ name: string; values?: string[]; additionalInfo?: string }>
  fulfillmentPolicyId: string
  paymentPolicyId: string
  returnPolicyId: string
  merchantLocationKey: string
}

const SCOPES = [
  'https://api.ebay.com/oauth/api_scope/sell.inventory',
  'https://api.ebay.com/oauth/api_scope/sell.account',
].join(' ')

export function ebayConfigured(env: EbayEnv): boolean {
  return Boolean(env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET && env.EBAY_RU_NAME && env.SLABORRAW_KV)
}

function hosts(env: EbayEnv) {
  const sandbox = (env.EBAY_ENV || 'sandbox') !== 'production'
  return {
    auth: sandbox ? 'https://auth.sandbox.ebay.com' : 'https://auth.ebay.com',
    api: sandbox ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com',
    media: sandbox ? 'https://apim.sandbox.ebay.com' : 'https://apim.ebay.com',
  }
}

export function ebayAuthorizeUrl(env: EbayEnv, state: string): string {
  const params = new URLSearchParams({
    client_id: env.EBAY_CLIENT_ID || '',
    redirect_uri: env.EBAY_RU_NAME || '',
    response_type: 'code',
    scope: SCOPES,
    state,
  })
  return `${hosts(env).auth}/oauth2/authorize?${params.toString()}`
}

export async function saveEbayState(env: EbayEnv, state: string, syncHash: string): Promise<void> {
  await env.SLABORRAW_KV!.put(`ebaystate:${state}`, syncHash, { expirationTtl: 600 })
}

export async function finishEbayOAuth(env: EbayEnv, code: string, state: string): Promise<void> {
  const syncHash = await env.SLABORRAW_KV!.get(`ebaystate:${state}`)
  if (!syncHash) throw new Error('eBay sign-in expired. Start Connect eBay again.')
  const token = await tokenRequest(env, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: env.EBAY_RU_NAME || '',
  })
  if (!token.refresh_token) throw new Error('eBay did not return a refresh token')
  const record: TokenRecord = {
    refreshToken: token.refresh_token,
    accessToken: token.access_token,
    expiresAt: Date.now() + Math.max(60, token.expires_in - 60) * 1000,
  }
  await env.SLABORRAW_KV!.put(`ebay:${syncHash}`, JSON.stringify(record))
  await env.SLABORRAW_KV!.delete(`ebaystate:${state}`)
}

export async function ebayStatus(env: EbayEnv, syncHash: string): Promise<{ connected: boolean; configured: boolean; env: string }> {
  const configured = ebayConfigured(env)
  const stored = configured ? await env.SLABORRAW_KV!.get(`ebay:${syncHash}`) : null
  return { connected: Boolean(stored), configured, env: env.EBAY_ENV === 'production' ? 'production' : 'sandbox' }
}

export async function ebayPolicies(env: EbayEnv, syncHash: string) {
  const token = await accessToken(env, syncHash)
  const api = hosts(env).api
  const [fulfillment, payment, returns, locations] = await Promise.all([
    ebayGet(api, token, '/sell/account/v1/fulfillment_policy?marketplace_id=EBAY_US'),
    ebayGet(api, token, '/sell/account/v1/payment_policy?marketplace_id=EBAY_US'),
    ebayGet(api, token, '/sell/account/v1/return_policy?marketplace_id=EBAY_US'),
    ebayGet(api, token, '/sell/inventory/v1/location'),
  ])
  return {
    fulfillment: (fulfillment.fulfillmentPolicies ?? []).map((policy: { fulfillmentPolicyId: string; name: string }) => ({
      id: policy.fulfillmentPolicyId,
      name: policy.name,
    })),
    payment: (payment.paymentPolicies ?? []).map((policy: { paymentPolicyId: string; name: string }) => ({
      id: policy.paymentPolicyId,
      name: policy.name,
    })),
    returns: (returns.returnPolicies ?? []).map((policy: { returnPolicyId: string; name: string }) => ({
      id: policy.returnPolicyId,
      name: policy.name,
    })),
    locations: (locations.locations ?? []).map((location: { merchantLocationKey: string; name?: string }) => ({
      id: location.merchantLocationKey,
      name: location.name || location.merchantLocationKey,
    })),
  }
}

export async function publishEbayListing(env: EbayEnv, syncHash: string, listing: EbayListingInput): Promise<{ listingId: string }> {
  const token = await accessToken(env, syncHash)
  const imageUrls = []
  for (const image of listing.imageDataUrls.slice(0, 4)) {
    imageUrls.push(await uploadImage(env, token, image))
  }
  const api = hosts(env).api
  await ebaySend(api, token, 'PUT', `/sell/inventory/v1/inventory_item/${encodeURIComponent(listing.sku)}`, {
    availability: { shipToLocationAvailability: { quantity: listing.quantity } },
    condition: listing.condition,
    conditionDescriptors: listing.conditionDescriptors,
    product: {
      title: listing.title.slice(0, 80),
      description: listing.description,
      aspects: listing.aspects,
      imageUrls,
    },
  })
  const offer = await ebaySend(api, token, 'POST', '/sell/inventory/v1/offer', {
    sku: listing.sku,
    marketplaceId: 'EBAY_US',
    format: 'FIXED_PRICE',
    availableQuantity: listing.quantity,
    categoryId: listing.categoryId,
    listingDescription: listing.description,
    listingPolicies: {
      fulfillmentPolicyId: listing.fulfillmentPolicyId,
      paymentPolicyId: listing.paymentPolicyId,
      returnPolicyId: listing.returnPolicyId,
    },
    merchantLocationKey: listing.merchantLocationKey,
    pricingSummary: { price: { currency: 'USD', value: listing.price.toFixed(2) } },
  })
  const published = await ebaySend(api, token, 'POST', `/sell/inventory/v1/offer/${offer.offerId}/publish`, {})
  return { listingId: String(published.listingId || '') }
}

async function uploadImage(env: EbayEnv, token: string, dataUrl: string): Promise<string> {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
  if (!match) throw new Error('Listing photo must be a data URL')
  const bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0))
  const form = new FormData()
  form.append('image', new Blob([bytes], { type: match[1] }), 'card.jpg')
  const response = await fetch(`${hosts(env).media}/commerce/media/v1_beta/image/create_image_from_file`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  })
  if (response.ok) {
    const body = (await response.json()) as { imageUrl?: string }
    if (body.imageUrl) return body.imageUrl
    const location = response.headers.get('Location')
    if (location) {
      const image = await ebayGet(hosts(env).media, token, location.replace(hosts(env).media, ''))
      if (image.imageUrl) return image.imageUrl
    }
  }
  return uploadTradingPicture(env, token, bytes, match[1])
}

async function uploadTradingPicture(env: EbayEnv, token: string, bytes: Uint8Array, mime: string): Promise<string> {
  const boundary = `slaborraw${Date.now()}`
  const xml = `<?xml version="1.0" encoding="utf-8"?><UploadSiteHostedPicturesRequest xmlns="urn:ebay:apis:eBLBaseComponents"><PictureName>card</PictureName></UploadSiteHostedPicturesRequest>`
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="XML Payload"\r\n\r\n${xml}\r\n--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="card.jpg"\r\nContent-Type: ${mime}\r\n\r\n`
  const tail = `\r\n--${boundary}--`
  const body = new Blob([head, bytes, tail])
  const response = await fetch(`${hosts(env).api}/ws/api.dll`, {
    method: 'POST',
    headers: {
      'X-EBAY-API-CALL-NAME': 'UploadSiteHostedPictures',
      'X-EBAY-API-SITEID': '0',
      'X-EBAY-API-COMPATIBILITY-LEVEL': '1193',
      'X-EBAY-API-IAF-TOKEN': token,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body,
  })
  const text = await response.text()
  const url = text.match(/<FullURL>([^<]+)<\/FullURL>/)?.[1]
  if (!url) throw new Error('eBay photo upload failed')
  return url
}

async function accessToken(env: EbayEnv, syncHash: string): Promise<string> {
  const raw = await env.SLABORRAW_KV!.get(`ebay:${syncHash}`)
  if (!raw) throw new Error('Connect eBay first')
  const record = JSON.parse(raw) as TokenRecord
  if (record.expiresAt > Date.now()) return record.accessToken
  const token = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: record.refreshToken, scope: SCOPES })
  const next: TokenRecord = {
    refreshToken: token.refresh_token || record.refreshToken,
    accessToken: token.access_token,
    expiresAt: Date.now() + Math.max(60, token.expires_in - 60) * 1000,
  }
  await env.SLABORRAW_KV!.put(`ebay:${syncHash}`, JSON.stringify(next))
  return next.accessToken
}

async function tokenRequest(env: EbayEnv, fields: Record<string, string>) {
  const basic = btoa(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`)
  const response = await fetch(`${hosts(env).api}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(fields),
  })
  const data = (await response.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; error_description?: string }
  if (!response.ok || !data.access_token) throw new Error(data.error_description || 'eBay token request failed')
  return { access_token: data.access_token, refresh_token: data.refresh_token, expires_in: data.expires_in ?? 7200 }
}

async function ebayGet(api: string, token: string, path: string) {
  const response = await fetch(`${api}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`eBay request failed (${response.status})`)
  return data as Record<string, any>
}

async function ebaySend(api: string, token: string, method: string, path: string, body: unknown) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Content-Language': 'en-US',
    },
    body: JSON.stringify(body),
  })
  const data = (await response.json().catch(() => ({}))) as Record<string, any>
  if (!response.ok) throw new Error(data.errors?.[0]?.message || `eBay request failed (${response.status})`)
  return data
}
