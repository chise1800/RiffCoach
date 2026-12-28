# RiffCoach

RiffCoach — десктопный тренажёр для электрогитары. Пользователь выбирает упражнение, читает табулатуру и отрабатывает фрагменты с регулировкой темпа и зацикливанием.

## Стек

- Tauri и Rust для десктопной оболочки.
- React и TypeScript для интерфейса.
- alphaTab для отображения и воспроизведения партитур MusicXML и GP5.

## Запуск

Этот первый коммит содержит структуру, документацию и пример упражнения. Для запуска нужно добавить приложение React и конфигурацию Tauri. После добавления манифеста и скрипта `tauri` установите Node.js LTS, Rust и системные зависимости Tauri. На Windows понадобятся MSVC Build Tools и WebView2. Из корня проекта выполните:

```sh
npm install
npm run tauri dev
```

Требования к MVP описаны в [docs/requirements.md](docs/requirements.md), макет интерфейса — в [DESIGN.md](DESIGN.md). Локальные упражнения перечислены в [catalog.json](assets/starter_songs/catalog.json).
