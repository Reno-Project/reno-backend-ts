import { z } from "zod";

const UNPRINTABLE = /[^\u0020-\u007E\u00A0-\u017F\u0218-\u021B\u2010-\u2027\u2030\u2039\u203A\u20AC\u2122]/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const CONTRACT_FIELD_LABELS = {
  contract_date: "Contract date",
  project_name: "Project / unit",
  business_name: "Business name",
  trn_number: "Commercial license number",
  primary_owner_name: "Name",
  primary_owner_country: "Country of residence",
  primary_owner_national_id: "EID number",
  total_amount: "Renovation value",
  downpayment_percent: "Downpayment %",
  months: "Installments",
} as const;

const isRealDate = (value: string) => {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

const text = (label: string) =>
  z
    .string({ required_error: `${label} is empty`, invalid_type_error: `${label} is empty` })
    .trim()
    .min(1, `${label} is empty`)
    .max(300, `${label} is too long`)
    .refine((v) => !UNPRINTABLE.test(v), `${label} has characters this PDF font cannot print (use Latin letters)`);

const optionalText = (label: string) =>
  z
    .string({ invalid_type_error: `${label} is empty` })
    .trim()
    .max(300, `${label} is too long`)
    .refine((v) => !UNPRINTABLE.test(v), `${label} has characters this PDF font cannot print (use Latin letters)`)
    .optional();

const date = (label: string) =>
  z
    .string({ required_error: `${label} is empty`, invalid_type_error: `${label} is empty` })
    .min(1, `${label} is empty`)
    .refine(isRealDate, `${label} must be a valid date`);

const number = (message: string) => z.number({ required_error: message, invalid_type_error: message }).finite(message);

const paymentSchema = z.object({
  name: z
    .string({ required_error: "needs a name", invalid_type_error: "needs a name" })
    .trim()
    .min(1, "needs a name")
    .max(200, "name is too long")
    .refine((v) => !UNPRINTABLE.test(v), "has characters this PDF font cannot print"),
  due_date: z
    .string()
    .refine((v) => v === "" || isRealDate(v), "needs a valid due date")
    .nullable()
    .optional(),
  amount: number("needs a numeric amount").min(0, "needs a numeric amount"),
});

export const contractInputSchema = z
  .object({
    type: z.enum(["individual", "business"], {
      errorMap: () => ({ message: "Homeowner type must be individual or business" }),
    }),
    fields: z.object({
      contract_date: date(CONTRACT_FIELD_LABELS.contract_date),
      project_name: text(CONTRACT_FIELD_LABELS.project_name),
      business_name: optionalText(CONTRACT_FIELD_LABELS.business_name),
      trn_number: optionalText(CONTRACT_FIELD_LABELS.trn_number),
      primary_owner_name: text(CONTRACT_FIELD_LABELS.primary_owner_name),
      primary_owner_country: text(CONTRACT_FIELD_LABELS.primary_owner_country),
      primary_owner_national_id: text(CONTRACT_FIELD_LABELS.primary_owner_national_id),
      total_amount: number("Renovation value must be a number above 0").positive(
        "Renovation value must be a number above 0"
      ),
      downpayment_percent: number("Downpayment must be between 0 and 100")
        .min(0, "Downpayment must be between 0 and 100")
        .max(100, "Downpayment must be between 0 and 100"),
      months: number("Installments must be a whole number up to 120")
        .int("Installments must be a whole number up to 120")
        .min(0, "Installments must be a whole number up to 120")
        .max(120, "Installments must be a whole number up to 120"),
    }),
    payments: z
      .array(paymentSchema, { required_error: "Add at least one payment" })
      .min(1, "Add at least one payment")
      .max(200, "Too many payments"),
  })
  .superRefine((input, ctx) => {
    if (input.type !== "business") return;
    for (const key of ["business_name", "trn_number"] as const) {
      if (!input.fields[key]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fields", key],
          message: `${CONTRACT_FIELD_LABELS[key]} is empty`,
        });
      }
    }
  });

export type ContractInput = z.infer<typeof contractInputSchema>;

export type ContractValidationProblem = {
  field: string;
  message: string;
};

export function contractValidationProblems(error: z.ZodError): ContractValidationProblem[] {
  return error.issues.map((issue) => {
    const [scope, key, prop] = issue.path;
    if (scope === "payments" && typeof key === "number") {
      return {
        field: prop === undefined ? `payments.${key}` : `payments.${key}.${String(prop)}`,
        message: `Payment row ${key + 1} ${issue.message}`,
      };
    }
    if (scope === "fields" && key !== undefined) {
      return { field: String(key), message: issue.message };
    }
    return { field: scope === undefined ? "body" : String(scope), message: issue.message };
  });
}
