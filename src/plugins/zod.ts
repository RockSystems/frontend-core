import z from "zod";
import { SharedConfig } from '../config'

/**
 * Текст порожнього обовʼязкового поля — `labels.required`. Викликає `SharedConfig.configure`; окремий
 * виклик у проєкті зайвий, але не шкодить. Свій `z.setErrorMap` ставити після `configure`.
 */
export function configZod() {
    z.setErrorMap((issue, ctx) => {
        // Ловим undefined / null
        if (issue.code === 'invalid_type' && (issue.received === 'undefined' || issue.received === 'null')) {
            return { message: SharedConfig.get().labels.required ?? ctx.defaultError };
        }

        return { message: ctx.defaultError };
    });
}

