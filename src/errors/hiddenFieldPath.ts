// vee-validate сама вирішує, кому віддати помилку поля, якого на екрані немає: сусідові, з чиєї
// назви починається його. Так помилка `volume_from` лягала під `volume`. Назва в дужках ні з чого
// не починається — такий запис вона знає (`[a.b]`), і помилка лишається за своїм полем.

/** `price.amount` і `rows[0].name` — всередині поля, а не його сусіди: там помилка на місці. */
const isInside = (path: string, parent: string): boolean => ['.', '['].includes(path.charAt(parent.length))

export class HiddenFieldPath {
  static mark(path: string, shown: readonly string[]): string {
    const isMistaken = !shown.includes(path) && shown.some(name => path.startsWith(name) && !isInside(path, name))

    return isMistaken ? `[${path}]` : path
  }

  static clean(path: string): string {
    return path.replace(/^\[(.+)\]$/, '$1')
  }
}
