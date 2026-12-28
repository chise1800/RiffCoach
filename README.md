# RiffCoach

RiffCoach — десктопная игра и тренажёр для электрогитары. Проект объединяет интерактивные табулатуры в духе Songsterr, проверку сыгранных нот по аудиовходу в духе Yousician и встроенный ИИ-чат-наставник для разбора упражнений.

## Стек

- Tauri и Rust для десктопной оболочки.
- React и TypeScript для интерфейса.
- alphaTab для отображения и воспроизведения партитур MusicXML и GP5.

## Запуск

Установите Node.js, pnpm и Rust. Для десктопного запуска на Windows нужны MSVC Build Tools и WebView2.

```sh
pnpm install
pnpm tauri dev
```

Для запуска в браузере используйте `pnpm dev`, для проверки типов и сборки фронтенда — `pnpm build`.

В библиотеке доступно встроенное упражнение. Можно добавить локальные MusicXML и Guitar Pro (.gp, .gp5, .gpx) через кнопку или перетаскивание. Импортированные файлы доступны до закрытия приложения. Файлы MIDI (.mid) принимаются библиотекой, для отображения табулатуры нужна версия в MusicXML или Guitar Pro.

Требования к MVP описаны в [docs/requirements.md](docs/requirements.md), макет интерфейса — в [DESIGN.md](DESIGN.md). Локальные упражнения перечислены в [catalog.json](assets/starter_songs/catalog.json).
