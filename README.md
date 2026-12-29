# frontend-core

Спільне фронтове ядро кількох проєктів: API-клієнт і обробка помилок, списки й таблиці, форми, модалки, фільтри, кнопки, хелпери. Тільки фронт: Vue, TypeScript, SCSS. PHP тут немає.

Ядро не знає проєктів: ні їхньої мови, ні кольорів, ні структури папок. Усе проєктне приходить через `SharedConfig` і токени стилів.

## Підключення в проєкт

Публічний пакет на npmjs.com, токен для встановлення не потрібен. У `package.json`:

```json
"@rock555/frontend-core": "3.1.0"
```

Імпорти `@/_shared/...` міняти не треба. У `vite.config` один плагін, він дає аліас і все інше, без чого dev-сервер падає на старті:

```ts
import { frontendCore } from '@rock555/frontend-core/vite'

plugins: [frontendCore(), /* ... */],
```

У `tsconfig.json`:

```json
"paths": {
  "@/_shared/*": ["./node_modules/@rock555/frontend-core/src/*"],
  "@/*": ["./resources/js/*"]
}
```

Свою копію `types/table.d.ts` прибрати: типи колонок ядро підключає само.

Залежності ядра (`peerDependencies`) ставить сам проєкт. Необов'язкові: `vis-data` і `vis-timeline` для `TimelineChart`, `vue-sonner` для `ExportButton`, `motion-v` для `SortControlPanel`.

Глобальні стилі ядра проєкт імпортує один раз в `app.ts`: `@/_shared/styles/table.scss` і `@/_shared/styles/toast.scss`.

Підключати конфіг так, щоб `SharedConfig.configure()` спрацював до першого рендера. На рівні модуля читати тексти не можна, це перевіряє `tests/core/config-timing.test.ts`.

## Що проєкт зобов'язаний дати

Через `additionalData` у налаштуваннях SCSS, повний список у [tests/fixtures/_tokens.scss](tests/fixtures/_tokens.scss):

- Поверхні й текст: `$color-page-bg`, `$color-surface`, `$color-border`, `$color-text`.
- `$color-border-strong`: рамки полів, не менше 3:1 до `$color-surface`.
- `$color-muted`: вторинний текст, не менше 4,5:1 до `$color-surface`.
- `$color-accent`: рамки, іконки, заливки без тексту, не менше 3:1.
- `$color-accent-ink`: текст акцентом і заливка під білим текстом, не менше 4,5:1 до `$color-surface` і `$color-accent-dim`.
- `$color-accent-dim`: фон вибраного.
- `$color-green-ink`, `$color-danger`: текст, не менше 4,5:1 до `$color-surface`.
- Бейджі й тости: `$color-green`, `$color-green-soft`, `$color-danger-soft`, `$color-danger-ink`, `$color-warning`, `$color-warning-soft`, `$color-warning-ink`, `$color-neutral-soft`, `$color-neutral-ink`, `$color-teal-soft`, `$color-teal-ink`.
- `$color-selected`, `$color-on-selected`: заливка вибраного (день у календарі, плитка) і текст на ній, не менше 4,5:1.
- Інше: `$radius`, `$table-cell-padding-x`, `$table-cell-padding-y`.
- Міксини: спільні (`bigMobile`, `anim`, `sectionCaption`, `scrollbarStyle`, `$anim-small-time` і брейкпоінти) дає ядро, проєкт лише пересилає їх у своєму `_mixins.scss`: `@forward '@/_shared/styles/mixins' with ($muted: $color-muted);`. Своє тільки `buttonPrimary` (вигляд головної кнопки, бренд проєкту).

Через `SharedConfig.configure()`, повний список у [src/config.ts](src/config.ts):

- `labels`: усі тексти інтерфейсу ядра. Числа й гроші ядро форматує само (`NumberHelper`, `MoneyHelper`); `formatNumber` і `formatMoney` — лише щоб замінити формат.
- `errors`: словник кодів бека, тексти за HTTP-статусом, текст за правилом валідації. Логіка ланцюжка в `errors/apiError.helper`, слова в проєкту. Бек ще не на кодах, а відповідає стандартною відмовою Laravel (`errors: { поле: [тексти] }`) — `errors.showDetail` покаже його текст під полем.
- `notifyError`: як показати помилку (тост, стор сповіщень, кнопка «Увійти»).
- `link`: компонент посилання для `UiButton`: `{ component: RouterLink, prop: 'to' }` чи `{ component: Link, prop: 'href' }`.
- `goBack`: «Назад» у `UiBackLink`.
- `currentPath` (необов'язково): шлях поточної сторінки для `UiPageTabs`, реактивно. Без нього — `window.location.pathname`.
- `searchVariants` (необов'язково): той самий запит в іншій розкладці, напр. `query => [uk.fromEn(query), uk.toEn(query)]` з `convert-layout/uk`. Пошук у списку в памʼяті (`useFuzzySearch`, `FilterSelect` без `fetchPage`, `SearchHelper.variants`) шукає й за ним; серверний — ні. Без нього — лише як набрали.
- `dateInput` (необов'язково): `'kit'` — поля дати (`DateFormInput`, `DateTimeFormInput`, `MonthFormInput`) кита з календарем: формат і назви місяців мовою `labels.dateLocale`, а не браузера, час без секунд. Без нього — системні поля, як раніше. Значення ті самі рядки (`YYYY-MM-DD`, `YYYY-MM-DDTHH:mm`, `YYYY-MM`).
- `labels.dateUnfinished` (необовʼязково): текст під полем, де дату чи час набрано не до кінця («12.мм.рррр», рік «26»): «Допишіть до кінця». Без нього — `labels.required`.
- `labels.exportLabel` (необовʼязково): підпис кнопки вивантаження `ExportButton`, `` format => `Експорт ${format}` ``. Без нього на кнопці лише формат: «CSV».
- `labels.submitFailed` і `errors.short` (необовʼязково): відмова сабміту форми на самій кнопці відправки — коротко в кнопці (код із `errors.short`, інакше `submitFailed`), повністю підказкою над нею, 4 секунди. Без `submitFailed` — тостом.
- `timeZone` (необовʼязково): пояс, у якому проєкт рахує дні, напр. `'Europe/Kiev'` (цю назву знають і старі браузери, `Europe/Kyiv` — ні). У ньому «Сьогодні», «Цей тиждень» та інші готові періоди, позначка сьогодні в календарях і поточна година. Без нього — пояс браузера. «Зараз» і «сьогодні» в проєкті брати теж звідси: `ClockHelper.now()`, `ClockHelper.today()`. У ньому ж показуються моменти часу (ISO із `Z` чи зсувом, мілісекунди, `Date`): `DateHelper.format`, `formatDateTime`, `DateTimeCell`. Дата без часу лишається як написана.
- `readOnly` (необов'язково): лише перегляд, реактивно — причина або `null` (напр. вхід під іншим користувачем). У кожній формі модалки кнопка відправки вимкнена з причиною в підказці, причина стоїть над кнопками, Enter форму не відправляє. Окремі кнопки дій поза формою не чіпає.
- `tableView` (необов'язково): своє сховище виду таблиць «розгорнутий / стиснутий» (`get`, `set`), напр. в акаунті. Без нього ядро памʼятає вибір у браузері, кнопка працює й так. Підписи кнопки — `labels.tableView`.

## Пресет «Мʼякий» і дизайн-система

Готовий вигляд — один рядок у точці входу після `table.scss`: `import '@/_shared/styles/presets/soft.scss'`. Пресет задає ручки `--ui-*` (нижче) і пастелі `--ui-pastel-*`, світлу й темну (`data-theme="dark"` на `<html>`). Як будувати екрани з блоків кіта — [docs/design-system.md](docs/design-system.md). Коли й чим закриваються вікна — [docs/modals.md](docs/modals.md). Що людина бачить, коли форма не зберігається, і що стається з набраною датою — [docs/forms.md](docs/forms.md). Як поводяться колонки таблиць — [docs/tables.md](docs/tables.md). Що бачить людина у списку з сервера після збою, без мережі чи наступного дня — [docs/lists.md](docs/lists.md). Без пресета вигляд колишній.

Блоки кіта для мʼякого вигляду: `UiCard` (`variant`: звичайна, `raised`, `inset`), `UiSettingCard` (значення + підпис + дії), `UiKpiGrid`, `UiTableCard`, `FiltersBar`, `UiSegmented`, `UiBadge`, `ModalCard`, `DateRangeField`, `UiToaster` (тости зі стабільною стопкою).

## Ручки вигляду (необовʼязково)

Радіуси, рамки, тіні й фони поверхонь і контролів ядро бере з CSS-змінних `--ui-*` із запасним значенням: проєкт, що їх не задає, виглядає як раніше. Проєкт задає їх у себе на `:root` (чи на темі), без правок ядра й без боротьби зі scoped-стилями. Кожна ручка обовʼязково із запасним значенням — це перевіряє `tests/core/boundaries.test.ts`.

- Картки (`UiCard`, `UiTableCard`, `FiltersBar`, картки `UiKpiGrid`): `--ui-card-bg`, `--ui-card-border` (уся рамка, напр. `none`), `--ui-card-radius`, `--ui-card-shadow`.
- Показники (`UiKpiGrid`): `--ui-kpi-radius`, `--ui-kpi-icon-radius`, `--ui-kpi-icon-bg`, `--ui-kpi-icon-color`, `--ui-kpi-value-size`, `--ui-kpi-value-weight`. Задані на одній картці, діють лише на неї.
- Кнопки (`UiButton`, крім `primary` — її вигляд дає `buttonPrimary` проєкту): `--ui-button-bg`, `--ui-button-border-color`, `--ui-button-radius`, `--ui-button-shadow`.
- Поля (`SmartField`, `DateFormInput`, `DateTimeFormInput`, `MonthFormInput`, `UiSearchInput`): `--ui-control-bg`, `--ui-control-border-color`, `--ui-control-radius`, `--ui-control-shadow`.
- Фільтри-плашки (`FilterSelect`, `DateRangeField`, `MonthField`): `--ui-chip-bg`, `--ui-chip-border-color`, `--ui-chip-radius`, `--ui-chip-shadow`; заповнений фільтр — `--ui-chip-active-bg`, `--ui-chip-active-border-color`, `--ui-chip-active-shadow`.
- Перемикачі (`UiSegmented`; обраний пункт і в `UiPageTabs`): `--ui-segment-bg`, `--ui-segment-border`, `--ui-segment-radius`, `--ui-segment-shadow`, `--ui-segment-item-radius`, `--ui-segment-active-bg`, `--ui-segment-active-shadow`, `--ui-segment-active-border-color`.
- Таблиця (`styles/table.scss`): `--ui-table-head-bg`, `--ui-table-head-border`, `--ui-table-row-border`, `--ui-table-hover-bg`, `--ui-table-totals-bg`, `--ui-table-totals-border`.
- Підписи (шапка таблиці, заголовок `UiCard` і `ModalSection`, міксин `sectionCaption`, бейдж з `isCaps`): `--ui-caption-transform`, `--ui-caption-spacing`, `--ui-caption-size`, `--ui-caption-weight`; підпис розділу (міксин `sectionCaption`) окремо — `--ui-section-caption-size`, `--ui-section-caption-weight`, `--ui-section-caption-color`; бейдж ще `--ui-badge-size`, `--ui-badge-weight`, `--ui-badge-spacing`, `--ui-badge-padding`.
- Розміри: таблиця `--ui-table-font-size`, `--ui-table-head-size`, `--ui-table-head-weight`, `--ui-table-head-py`, `--ui-table-cell-py`, `--ui-table-cell-px` (відступи й шапки, й комірок — одна змінна, тож щільність без щілин); картка `--ui-card-padding`, `--ui-card-gap`; показники `--ui-kpi-padding`, `--ui-kpi-gap`, `--ui-kpi-align`, `--ui-kpi-icon-size`, `--ui-kpi-body-direction` (`column-reverse` — підпис над числом), `--ui-kpi-body-gap`, `--ui-kpi-label-size`; кнопки `--ui-button-height`, `--ui-button-height-sm`, `--ui-button-px`; поля `--ui-control-height` (однорядкове поле, дата, список, пошук — рівно цієї висоти), `--ui-control-py` (вертикальний відступ однорядкового поля; з висотою — `0`), `--ui-control-px`; фільтри-плашки й `FilterCheckbox` — `--ui-chip-height`; вузька модалка (`ModalCard size="sm"`) — `--ui-modal-sm-width`.
- Показники, вирівнювання: `--ui-kpi-body-align: stretch` і `--ui-kpi-body-justify: flex-start` (з `column-reverse`) — числа сусідніх карток на одній лінії, хоч підпис у два рядки; `--ui-kpi-balance: 1` — ряди порівну (8 карток — 4 + 4, а не 6 + 2).
- Таблиця, вирівнювання й край: `--ui-table-cell-valign` (`top` — однорядкова комірка на рівні першого рядка дворядкової), `--ui-table-toggle-valign`, `--ui-table-actions-valign` і `--ui-table-actions-pt` (кнопки рядка, колонка `actions`); тінь біля краю широкої таблиці (`UiTableCard`, лише поки є куди гортати) — `--ui-table-edge`, `--ui-table-edge-width`. Колір підкладки іконки показника за метрикою — поле `pastel` картки `UiKpiGrid` (з пресетом).
- Прапорець фільтра (`FilterCheckbox`): плашка — ручки `--ui-chip-*` (обраний — `--ui-chip-active-bg`, `--ui-chip-active-color`, `--ui-chip-active-border-color`); коробка — `--ui-check-size`, `--ui-check-radius`, `--ui-check-opacity`, `--ui-check-bg`, `--ui-check-border-color`, обрана — `--ui-check-on-bg`, `--ui-check-on-border-color`, `--ui-check-on-color` (галочка).
- Вибір варіанта (`RadioSegmentFormInput`): `--ui-choice-track-bg`, `--ui-choice-track-padding`, `--ui-choice-track-shadow`, `--ui-choice-radius`, `--ui-choice-item-radius`, `--ui-choice-gap`, `--ui-choice-overlap`, `--ui-choice-border`, `--ui-choice-bg`, `--ui-choice-color`, `--ui-choice-hover-bg`, `--ui-choice-active-bg`, `--ui-choice-active-border-color`, `--ui-choice-active-color`, `--ui-choice-active-shadow`.
- Шапка картки (`UiCard`): `--ui-card-title-size`, `--ui-card-title-weight`, `--ui-card-title-color`, `--ui-card-title-height`, `--ui-card-icon-size`, `--ui-card-icon-radius`, `--ui-card-icon-bg`, `--ui-card-icon-color`; обʼєм `--ui-card-raised-shadow`, `--ui-card-inset-bg`, `--ui-card-inset-shadow`; `UiSettingCard` — `--ui-setting-value-size`, `--ui-setting-value-weight`.
- Інше: бейдж `--ui-badge-dot`; сітка показників `--ui-kpi-grid-gap`; смуга фільтрів `--ui-filters-padding`, `--ui-filters-bg`, `--ui-filters-border`, `--ui-filters-shadow`; пункт перемикача `--ui-segment-item-padding`; таблиця `--ui-table-stripe-bg` (зебра), `--ui-table-key-weight`, `--ui-table-sub-weight`; модалка `--ui-modal-padding`, `--ui-modal-gap`, `--ui-modal-title-size`, `--ui-modal-header-pb`, `--ui-modal-footer-pt`, `--ui-modal-divider`; вибір дат `--ui-date-*` (дні, діапазон, сьогодні, навігація, пресети).
- Спливні вікна (`UiPopover`, список `FilterSelect`, `UiSelect`, `MonthField`, `DateRangeField`): `--ui-popover-bg`, `--ui-popover-border`, `--ui-popover-radius`, `--ui-popover-shadow`, `--ui-popover-divider` (лінія під пошуком). Модалка (`BaseModal`): `--ui-modal-border`, `--ui-modal-radius`, `--ui-modal-shadow`. Бейдж: `--ui-badge-radius`.
- Обʼєм і натискання. Кнопки: `--ui-button-hover-bg`, `--ui-button-hover-border-color`, `--ui-button-hover-shadow`, `--ui-button-hover-transform`, `--ui-button-active-shadow`; ghost — `--ui-button-ghost-bg`, `--ui-button-ghost-border-color`, `--ui-button-ghost-shadow`, `--ui-button-ghost-hover-bg`, `--ui-button-ghost-hover-shadow`, `--ui-button-active-shadow-ghost`; danger — `--ui-button-danger-shadow`, `--ui-button-active-shadow-danger`; `UiIconButton` (outlined) — `--ui-icon-button-bg`, `--ui-icon-button-border-color`, `--ui-icon-button-radius`, `--ui-icon-button-shadow`. Поле у фокусі — `--ui-control-focus-shadow`. Фільтр при наведенні — `--ui-chip-hover-border-color`, `--ui-chip-hover-shadow`, `--ui-chip-active-hover-border-color`, `--ui-chip-active-hover-shadow`. Заданий період і місяць (`DateRangeField`, `MonthField`) — `--ui-date-trigger-bg`, `--ui-date-trigger-shadow`, `--ui-date-trigger-hover-shadow`, `--ui-date-trigger-open-border-color`, `--ui-date-trigger-open-shadow` (без них — як фільтр). Підкладки іконок — `--ui-card-icon-shadow`, `--ui-kpi-icon-shadow`.
- Список форми (`UiSelect`, у проєкті з `selectInput: 'kit'`): тригер — ручки полів `--ui-control-*`; порожній і з обраним значенням окремо — `--ui-select-bg`, `--ui-select-shadow`, `--ui-select-filled-bg`, `--ui-select-filled-shadow`, `--ui-select-hover-border-color`. Пункти списків і меню (`FilterSelect`, `UiSelect`): `--ui-menu-item-padding`, `--ui-menu-item-radius`, `--ui-menu-item-hover-bg`, `--ui-menu-item-hover-shadow`; пошук у списку — `--ui-menu-search-margin`, `--ui-menu-search-radius`, `--ui-menu-search-bg`, `--ui-menu-search-shadow`; позначка — `--ui-check-bg`, `--ui-check-border-color`, `--ui-check-shadow`, `--ui-check-on-shadow`.
- Вкладки (`UiPageTabs`): доріжка `--ui-tabs-bg`, `--ui-tabs-shadow`, `--ui-tabs-padding`, `--ui-tabs-gap`, `--ui-tabs-radius`; пункт `--ui-tabs-item-padding`, `--ui-tabs-item-radius`, `--ui-tabs-item-size`.
- Вибір дат (`DateRangeField`), круглі дні: `--ui-date-circle: ''` вмикає кружечок дня (`--ui-date-circle-size`), наведення `--ui-date-hover-circle`, `--ui-date-hover-circle-shadow`, кінці `--ui-date-end-circle`, `--ui-date-end-circle-shadow`; смуга діапазону `--ui-date-range-bg`, на кінцях `--ui-date-start-bg`, `--ui-date-end-bg`, `--ui-date-single-bg`, скруглення на краю тижня `--ui-date-band-radius`, відступ між тижнями `--ui-date-row-gap`; сьогодні крапкою `--ui-date-today-dot: ''` (`--ui-date-today-dot-color`); дні сусідніх місяців `--ui-date-outside-visibility`; лінії `--ui-date-divider`, `--ui-date-sep-bg`; розміри `--ui-date-title-size`, `--ui-date-caption-size`, `--ui-date-weekday-size`, `--ui-date-cal-padding`, `--ui-date-presets-width`, `--ui-date-presets-padding`, `--ui-date-preset-wrap`; навігація `--ui-date-nav-bg`, `--ui-date-nav-hover-shadow`, `--ui-date-nav-active-shadow`; підвал `--ui-date-foot-padding`, `--ui-date-foot-height`, `--ui-date-foot-radius`, `--ui-date-apply-bg`, `--ui-date-apply-shadow`, `--ui-date-apply-active-shadow`.
- Шапка картки: `--ui-card-title-wrap: nowrap` — назва одним рядком, дії переносяться під неї. Тости (`styles/toast.scss`): `--ui-toast-move` (рух стопки), `--ui-toast-leave` (відліт закритого), `--ui-toast-ease`. Хвиля натискання: `--ui-ripple-opacity`.

Свій варіант кнопки (`<UiButton variant="violet">`) проєкт описує глобально. Селектор `.ui-btn.ui-btn--violet.ui-btn--violet`: scoped-стилі кнопки в ядрі сильніші за один клас.

## Як змінювати ядро

Коду ядра в проєктах немає, тому правити його там нема де. Будь-яка правка йде сюди.

1. Запустіть проєкт на ядрі з папки, правки видно одразу, публікувати нічого не треба:

   ```bash
   CORE_PATH=../frontend-core npm run dev
   ```

   У PowerShell: `$env:CORE_PATH="../frontend-core"; npm run dev`. Шлях рахується від папки, де запускаєте, тож де фронт лежить глибше, це `../../frontend-core`.

2. Відкрийте PR: у ньому нова `version` у `package.json` і запис у [CHANGES.md](CHANGES.md).
   - патч `3.1.1`: виправлення, проєктам нічого робити не треба;
   - мінор `3.2.0`: нова можливість зі значенням за замовчуванням, старе працює як було;
   - мажор `4.0.0`: ламає проєкти (новий обов'язковий токен чи підпис, видалення, зміна поведінки), у `CHANGES.md` пишемо, що зробити проєкту.
3. CI перевіряє типи, лінт, межі ядра, нову версію, а тоді ставить правку в чисті копії всіх проєктів. Червоне в проєкті означає, що правка його ламає. Для мажора це очікувано: перед вами список того, що зробити. Розкладку й ширини перевіряють тести в справжньому браузері (`tests/browser`), для них потрібен установлений Chrome. Локально те саме: `npm run check` і `npm run check:projects`.
4. Після вливання в `main` пакет і тег з'являються самі, руками нічого не ставимо.
5. Проєкти піднімають версію звичайним PR одразу після виходу:

   ```bash
   npm install --save-exact @rock555/frontend-core@latest
   ```

Само в проєкт нічого не приїде: у `package.json` стоїть точна версія, без `^`, тож ні `npm update`, ні оновлення lock-файлу нової версії не підтягнуть, а невдала публікація нічого не зламає. Відкотитись можна так само, вказавши номер попередньої версії.

Публікація йде лише з CI, без токена. На npm для пакета ввімкнено двофакторну перевірку без обхідних токенів. Назву `release.yml` не міняємо: npm довіряє саме цьому файлу.

## Чого в ядрі бути не може

Це перевіряє `tests/core/boundaries.test.ts`, і CI падає:

- тексти інтерфейсу, вони приходять через `SharedConfig`;
- імпорти `@/` і вихід за межі `src`;
- пакети, яких немає в `peerDependencies`;
- кольори літералами, дозволені лише нейтральні тіні, затемнення під модалкою й білий значок на залитій кнопці;
- стилі, що беруть щось поза контрактом токенів;
- те, що не можна показувати: пакет публічний, тож ні секретів, ні адрес серверів, ні пошти, ні назв проєктів, ні бізнес-логіки. Версію вже могли скачати, тож назад це не забрати.
