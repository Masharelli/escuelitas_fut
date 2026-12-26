import { z } from "zod";
import { MobileApiError } from "./http";

const moduleName = z.enum(["admin", "coach", "league", "family-payments"]);
const policySchema = z.record(z.string().min(1), z.array(moduleName));
type ModuleName = z.infer<typeof moduleName>;

let lastRaw: string | undefined;
let disabled: z.infer<typeof policySchema> = {};
let invalid = false;

export function mobileModuleEnabled(module: ModuleName, schoolId: string) {
  const raw = process.env.MOBILE_DISABLED_MODULES?.trim() || "";
  if (raw !== lastRaw) {
    lastRaw = raw;
    try {
      disabled = raw ? policySchema.parse(JSON.parse(raw)) : {};
      invalid = false;
    } catch {
      invalid = true;
      console.error("MOBILE_DISABLED_MODULES inválida.");
    }
  }
  return !invalid && !disabled["*"]?.includes(module) &&
    !(Object.hasOwn(disabled, schoolId) && disabled[schoolId].includes(module));
}

export function requireMobileModule(module: ModuleName, schoolId: string) {
  if (!mobileModuleEnabled(module, schoolId)) {
    throw new MobileApiError(403, "MODULE_DISABLED", "Esta función está temporalmente deshabilitada en la app.");
  }
}
