import bcrypt from "bcryptjs";
import { z } from "zod";

export const newPasswordSchema = z.string()
  .min(8, "La contraseña debe tener al menos 8 caracteres")
  .refine((password) => !bcrypt.truncates(password), "La contraseña es demasiado larga");
