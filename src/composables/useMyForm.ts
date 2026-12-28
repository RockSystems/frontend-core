import {toTypedSchema} from "@vee-validate/zod";
import {FormOptions, useForm} from 'vee-validate';
import {computed, getCurrentInstance, provide, watch} from 'vue';
import {SharedConfig} from "../config";
import {z} from 'zod';
import {FormHelper, PathInto} from "../helpers/form.helper";
import {useModalCloseBlocker, useModalDirtyGuard} from "../plugins/modals.plugin";
import {MountedFields, MountedFieldsKey} from "./useFormField";

/** Скільки чекаємо відповіді, не даючи закрити вікно. Звичайне збереження швидше, а завислий сервер не має людину замикати. */
const SAVING_LOCK_MS = 5000;

interface IExtendValidation<T extends z.ZodTypeAny> {
    (schema: T, fNames: PathInto<T>): z.ZodTypeAny;
}

export type UseMyFormConfig<T extends z.ZodTypeAny> = {
    extendValidation?: IExtendValidation<T>,
} & FormOptions<z.infer<T>>

export function useMyForm<T extends z.ZodTypeAny>(schema: T, config: UseMyFormConfig<T>) {
    const {extendValidation, ...formOptions} = config;
    const fNames: PathInto<T> = FormHelper.names<T>();

    // Имена полей формы списком. Нужны разбору ошибок бэка: он присылает пути
    // СВОИХ полей запроса (`payment_date`), а форма зовёт их по-своему
    // (`month`), и без этого списка ошибка молча уезжала в несуществующее поле.
    // Плоский уровень — вложенных схем в проекте нет (см. ApiErrorHelper).
    const fieldPaths: string[] = schema instanceof z.ZodObject
        ? Object.keys(schema.shape as Record<string, unknown>)
        : [];

    const mountedFields = new MountedFields();
    if (getCurrentInstance()) provide(MountedFieldsKey, mountedFields);

    const typedSchema = toTypedSchema(
        extendValidation ? extendValidation(schema, fNames) : schema
    );

    const formContext = useForm({
        // Поле, сховане `v-if`, лишає своє значення. Без цього воно зникало з форми, схема
        // відмовляла через поле, якого на екрані немає, і «Зберегти» мовчки нічого не робило.
        keepValuesOnUnmount: true,
        ...formOptions,
        validationSchema: {
            ...typedSchema,
            // Недописана дата — помилка її поля: у формі лишилось старе або порожнє значення, і
            // збереглось би воно, а не те, що людина бачить. Інші помилки цього поля — про старе.
            parse: async (values, context) => {
                const result = await typedSchema.parse(values, context);
                const paths = mountedFields.unfinishedPaths;
                if (!paths.length) return result;

                const {dateUnfinished, required} = SharedConfig.get().labels;

                return {
                    errors: [
                        ...result.errors.filter(({path}) => !path || !paths.includes(path)),
                        ...paths.map(path => ({path, errors: [dateUnfinished ?? required]})),
                    ],
                };
            },
        },
    });

    const {meta, isSubmitting} = formContext;
    // «Форма зайнята» = йде сабміт, а НЕ «невалідна» і не «перевіряється».
    // handleSubmit піднімає isSubmitting ще до колбека і сам чекає валідацію.
    // meta.pending сюди не беремо: поле перевіряється на blur, тобто саме тоді,
    // коли натискають «Зберегти». Кнопка на мить ставала disabled між mousedown
    // і mouseup, і браузер ковтав клік — форма не відправлялась з першого разу.
    const isBusy = computed(() => isSubmitting.value)

    // Набране, але не збережене: закриття модалки спершу перепитає. Після
    // успіху модалку закриває resolve(), повз цю перевірку.
    useModalDirtyGuard(() => meta.value.dirty);

    // Поки йде запит, вікно не закрити: питання «закрити без збереження?» було б
    // неправдою, дані вже летять. Збереглось — вікно закриє resolve(), ні — лишиться
    // з набраним. Відповіді довго немає — закрити можна, але з питанням: дані могли й зберегтись.
    let savingSince = 0;
    watch(isSubmitting, isSaving => { savingSince = isSaving ? Date.now() : 0 }, {flush: 'sync'});
    useModalCloseBlocker(() => isSubmitting.value && Date.now() - savingSince < SAVING_LOCK_MS);
    useModalDirtyGuard(() => isSubmitting.value, {message: SharedConfig.get().labels.closeWhileSaving, priority: 1});

    return {
        ...formContext,
        fNames,
        fieldPaths,
        mountedFields,
        isBusy,
    };
}
