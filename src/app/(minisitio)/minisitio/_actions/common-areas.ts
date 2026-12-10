"use server";

import { revalidatePath } from "next/cache";
import { requireCondominoSession } from "@/shared/application/auth/condomino-session";
import {
  CommonAreaError,
  createResidentCommonAreaRequest,
  type CreateResidentCommonAreaRequestInput,
} from "@/modules/common-areas";

export async function createResidentCommonAreaRequestAction(
  input: CreateResidentCommonAreaRequestInput,
): Promise<
  | { ok: true; id: string; folio: string; duplicatePrevented: boolean }
  | { ok: false; error: string }
> {
  try {
    const session = await requireCondominoSession();
    const res = await createResidentCommonAreaRequest(
      session.condominiumId,
      session.userId,
      input,
    );
    revalidatePath("/minisitio/areas-comunes");
    revalidatePath("/areas-comunes");
    return { ok: true, ...res };
  } catch (error) {
    if (error instanceof CommonAreaError) {
      return { ok: false, error: error.message };
    }
    console.error("[minisitio/common-areas] create failed:", error);
    return {
      ok: false,
      error: "No fue posible enviar tu solicitud de área común. Intenta nuevamente.",
    };
  }
}
