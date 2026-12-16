// Відмова бека під полем (422: «таке значення вже використовується») тримається, доки людина
// не змінить саме це поле.
//
// Без цього її стирала правка будь-якого іншого поля: vee-validate, перевіряючи одне поле,
// проганяє схему форми й ставить помилки всім уже перевіреним полям, а схема про відмову бека
// не знає. Найпомітніше — Enter у полі суми: після відповіді фокус іде до поля з помилкою,
// поле суми втрачає фокус, перевіряється — і щойно показаний текст зникав.

type FieldValue = (path: string) => unknown

/** Значення поля для порівняння: шляхи `parts[0].rate`, обʼєкти й масиви — за вмістом. */
function snapshot(value: unknown): string {
  return JSON.stringify(value ?? null)
}

export class ServerFieldErrors {
  private readonly kept = new Map<string, { text: string; value: string }>()

  constructor(private readonly valueOf: FieldValue) {}

  /** Запамʼятати відмову бека разом зі значенням поля, з яким її дали. */
  remember(fields: Record<string, string>): void {
    for (const [path, text] of Object.entries(fields)) {
      this.kept.set(path, { text, value: snapshot(this.valueOf(path)) })
    }
  }

  /** Новий сабміт: відповідає знову бек, старі відмови вже нічого не кажуть. */
  clear(): void {
    this.kept.clear()
  }

  /**
   * Після будь-якої перевірки форми: поле з відмовою, яке не змінювали, а помилку з нього
   * зняли, — повернути її. Змінене поле відпускаємо: тепер про нього каже схема, а бек —
   * при наступному сабміті.
   */
  restore(errors: Partial<Record<string, string | undefined>>, setFieldError: (path: string, text: string) => void): void {
    for (const [path, kept] of this.kept) {
      if (snapshot(this.valueOf(path)) !== kept.value) {
        this.kept.delete(path)
        continue
      }
      if (errors[path] !== kept.text) setFieldError(path, kept.text)
    }
  }
}

/** Значення за шляхом форми (`name`, `parts[0].rate`) — так vee-validate зве поля. */
export function valueAtPath(values: unknown, path: string): unknown {
  return path
    .split(/[.[\]]+/)
    .filter(Boolean)
    .reduce<unknown>(
      (current, key) => (current !== null && typeof current === 'object' ? (current as Record<string, unknown>)[key] : undefined),
      values,
    )
}
