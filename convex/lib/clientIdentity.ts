export type ClientType = "individual" | "business";

export interface ClientIdentitySource {
  clientType?: ClientType | null;
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
  nip?: string | null;
  email?: string | null;
  phone?: string | null;
  street?: string | null;
  buildingNumber?: string | null;
  apartmentNumber?: string | null;
  postalCode?: string | null;
  city?: string | null;
}

export interface OrderBillingOverride {
  clientType: ClientType;
  companyName?: string | null;
  nip?: string | null;
  street?: string | null;
  buildingNumber?: string | null;
  apartmentNumber?: string | null;
  postalCode?: string | null;
  city?: string | null;
}

export interface ResolvedBillingIdentity {
  clientType: ClientType;
  isBusiness: boolean;
  isOverridden: boolean;
  displayName: string;
  firstName: string;
  lastName: string;
  companyName?: string;
  nip?: string;
  email?: string;
  phone?: string;
  street?: string;
  buildingNumber?: string;
  apartmentNumber?: string;
  postalCode?: string;
  city?: string;
}

/**
 * Usuwa znaki niedozwolone w nazwach folderów Google Drive.
 */
export function sanitizeDriveFolderSegment(value?: string | null): string {
  return (value ?? "").replace(/[/\\:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Jedno źródło prawdy dla nazwy głównego folderu klienta w Google Drive.
 * - Firma (z nazwą firmy): `{companyName}`
 * - Osoba prywatna: `{lastName}_{firstName}`
 */
export function formatClientFolderName(client: {
  clientType?: ClientType | null;
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
}): string {
  const companyName = sanitizeDriveFolderSegment(client.companyName);
  if (client.clientType === "business" && companyName) {
    return companyName;
  }

  const lastName = sanitizeDriveFolderSegment(client.lastName);
  const firstName = sanitizeDriveFolderSegment(client.firstName);
  if (lastName && firstName) {
    return `${lastName}_${firstName}`;
  }
  return lastName || firstName || "Klient";
}

/**
 * Wylicza efektywne dane nabywcy / typu klienta dla zlecenia.
 * Gdy ustawione jest `order.billingOverride`, ma ono pierwszeństwo nad danymi z karty klienta.
 */
export function resolveBillingIdentity(
  client: ClientIdentitySource,
  order?: { billingOverride?: OrderBillingOverride | null } | null,
): ResolvedBillingIdentity {
  const override = order?.billingOverride ?? undefined;
  const effectiveType: ClientType = override
    ? override.clientType
    : client.clientType === "business"
      ? "business"
      : "individual";

  const firstName = (client.firstName ?? "").trim();
  const lastName = (client.lastName ?? "").trim();
  const isBusiness = effectiveType === "business";

  const rawCompanyName = override
    ? override.companyName ?? undefined
    : client.companyName ?? undefined;
  const companyName = rawCompanyName?.trim() || undefined;

  const rawNip = override ? override.nip ?? undefined : client.nip ?? undefined;
  const nip = rawNip?.trim() || undefined;

  const useOverrideAddress =
    override !== undefined &&
    (override.street !== undefined ||
      override.buildingNumber !== undefined ||
      override.apartmentNumber !== undefined ||
      override.postalCode !== undefined ||
      override.city !== undefined);

  const street = (useOverrideAddress ? override?.street : client.street)?.trim() || undefined;
  const buildingNumber =
    (useOverrideAddress ? override?.buildingNumber : client.buildingNumber)?.trim() || undefined;
  const apartmentNumber =
    (useOverrideAddress ? override?.apartmentNumber : client.apartmentNumber)?.trim() || undefined;
  const postalCode =
    (useOverrideAddress ? override?.postalCode : client.postalCode)?.trim() || undefined;
  const city = (useOverrideAddress ? override?.city : client.city)?.trim() || undefined;

  const personName = [firstName, lastName].filter(Boolean).join(" ").trim();
  const displayName =
    isBusiness && companyName ? companyName : personName || companyName || "Klient";

  return {
    clientType: effectiveType,
    isBusiness,
    isOverridden: override !== undefined,
    displayName,
    firstName,
    lastName,
    companyName: isBusiness ? companyName : undefined,
    nip,
    email: client.email?.trim() || undefined,
    phone: client.phone?.trim() || undefined,
    street,
    buildingNumber,
    apartmentNumber,
    postalCode,
    city,
  };
}
