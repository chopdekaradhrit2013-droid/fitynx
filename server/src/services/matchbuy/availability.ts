import type { DeliveryAvailability, RawCatalogProduct, RegionVerification } from "./types.js";

const COUNTRY_NAMES: Record<string, string> = {
  IN: "India",
  US: "United States",
  GB: "United Kingdom",
  UK: "United Kingdom",
  AE: "United Arab Emirates",
  SG: "Singapore",
  CA: "Canada",
  AU: "Australia",
};

const pincodeCache = new Map<string, { expires: number; data: RegionVerification }>();
const shopifyRegionCache = new Map<string, { expires: number; supportsCountry: boolean }>();

export function getCountryName(code: string): string {
  return COUNTRY_NAMES[code.toUpperCase()] || code.toUpperCase();
}

/**
 * Verifies postal/PIN code validity and delivery post-office status.
 * Uses the official India Post API for Indian 6-digit PIN codes.
 */
export async function verifyRegionAndPostalCode(
  country: string,
  postalCode?: string
): Promise<RegionVerification> {
  const cleanCountry = (country || "IN").trim().toUpperCase();
  const countryName = getCountryName(cleanCountry);
  const cleanPin = (postalCode || "").trim();

  if (!cleanPin) {
    return {
      country: cleanCountry,
      countryName,
      postalValid: null,
      postalServiceable: null,
      regionLabel: null,
      note: "Enter a PIN / postal code to check regional delivery serviceability.",
    };
  }

  if (cleanCountry === "IN") {
    if (!/^\d{6}$/.test(cleanPin)) {
      return {
        country: cleanCountry,
        countryName,
        postalCode: cleanPin,
        postalValid: false,
        postalServiceable: false,
        regionLabel: null,
        note: "Indian PIN codes must be 6 digits.",
      };
    }

    const cached = pincodeCache.get(cleanPin);
    if (cached && cached.expires > Date.now()) {
      return cached.data;
    }

    try {
      const res = await fetch(`https://api.postalpincode.in/pincode/${cleanPin}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(4500),
      });

      if (res.ok) {
        const json = (await res.json()) as Array<{
          Status: string;
          PostOffice?: Array<{ District?: string; State?: string; DeliveryStatus?: string }>;
        }>;
        const entry = json?.[0];
        if (entry?.Status === "Success" && Array.isArray(entry.PostOffice) && entry.PostOffice.length > 0) {
          const office = entry.PostOffice.find(o => o.DeliveryStatus === "Delivery") || entry.PostOffice[0];
          const serviceable = entry.PostOffice.some(o => o.DeliveryStatus === "Delivery");
          const regionLabel = [office.District, office.State].filter(Boolean).join(", ");
          const result: RegionVerification = {
            country: cleanCountry,
            countryName,
            postalCode: cleanPin,
            postalValid: true,
            postalServiceable: serviceable,
            regionLabel: regionLabel || "India",
            note: serviceable
              ? `PIN ${cleanPin} verified active for delivery (${regionLabel || "India"}).`
              : `PIN ${cleanPin} (${regionLabel}) is marked Non-Delivery by India Post.`,
          };
          pincodeCache.set(cleanPin, { expires: Date.now() + 1000 * 60 * 30, data: result });
          return result;
        }

        const invalidResult: RegionVerification = {
          country: cleanCountry,
          countryName,
          postalCode: cleanPin,
          postalValid: false,
          postalServiceable: false,
          regionLabel: null,
          note: `PIN ${cleanPin} was not found in the India Post directory.`,
        };
        pincodeCache.set(cleanPin, { expires: Date.now() + 1000 * 60 * 10, data: invalidResult });
        return invalidResult;
      }
    } catch {
      return {
        country: cleanCountry,
        countryName,
        postalCode: cleanPin,
        postalValid: null,
        postalServiceable: null,
        regionLabel: null,
        note: `Could not reach India Post API to verify PIN ${cleanPin}.`,
      };
    }
  }

  return {
    country: cleanCountry,
    countryName,
    postalCode: cleanPin,
    postalValid: cleanPin.length >= 3,
    postalServiceable: null,
    regionLabel: countryName,
    note: `No regional postal API configured for ${countryName}; retailer checkout determines exact postal eligibility.`,
  };
}

/**
 * Checks a Shopify storefront's /browsing_context_suggestions.json endpoint to confirm
 * whether it officially supports the user's selected country.
 */
export async function checkShopifyCountrySupport(baseUrl: string, countryCode: string): Promise<boolean> {
  const key = `${baseUrl}::${countryCode}`;
  const cached = shopifyRegionCache.get(key);
  if (cached && cached.expires > Date.now()) {
    return cached.supportsCountry;
  }

  try {
    const res = await fetch(`${baseUrl}/browsing_context_suggestions.json?country=${encodeURIComponent(countryCode)}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
      },
      signal: AbortSignal.timeout(3500),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        detected_values?: { country?: { handle?: string } };
        suggestions?: Array<{ country?: { handle?: string } }>;
      };
      const detected = data?.detected_values?.country?.handle?.toUpperCase();
      const suggested = (data?.suggestions || []).some(
        s => s?.country?.handle?.toUpperCase() === countryCode.toUpperCase()
      );
      const supports = detected === countryCode.toUpperCase() || suggested;
      shopifyRegionCache.set(key, { expires: Date.now() + 1000 * 60 * 15, supportsCountry: supports });
      return supports;
    }
  } catch {
    // ignore timeout
  }
  return false;
}

/**
 * Evaluates regional delivery state independently from general item stock.
 * Never claims delivery is available unless verified against retailer support & region/PIN checks.
 */
export function evaluateRegionalDelivery(
  product: RawCatalogProduct,
  region: RegionVerification
): { deliveryStatus: DeliveryAvailability; deliveryLabel: string } {
  const countrySupported = product.supportedCountries.includes(region.country);

  if (!countrySupported) {
    const shipsTo = product.supportedCountries.map(getCountryName).join(", ");
    return {
      deliveryStatus: "delivery_unavailable",
      deliveryLabel: `Delivery unavailable in ${region.countryName} (ships to ${shipsTo})`,
    };
  }

  if (region.postalValid === false || region.postalServiceable === false) {
    return {
      deliveryStatus: "delivery_unavailable",
      deliveryLabel: `Delivery unavailable in user's region (${region.note})`,
    };
  }

  if (
    region.country === "IN" &&
    region.postalValid === true &&
    region.postalServiceable === true &&
    product.countryCheckedViaApi === true
  ) {
    return {
      deliveryStatus: "delivery_available",
      deliveryLabel: `Delivery available in ${region.regionLabel || "your region"} (PIN ${region.postalCode})`,
    };
  }

  if (!region.postalCode) {
    return {
      deliveryStatus: "unverified",
      deliveryLabel: `Availability unverified — enter PIN code to check ${region.countryName} delivery`,
    };
  }

  return {
    deliveryStatus: "unverified",
    deliveryLabel:
      region.country === "IN" && region.regionLabel
        ? `Availability unverified (PIN ${region.postalCode} in ${region.regionLabel} valid; confirm courier at ${product.retailer})`
        : `Availability unverified — confirm ${region.countryName} delivery at ${product.retailer}`,
  };
}
