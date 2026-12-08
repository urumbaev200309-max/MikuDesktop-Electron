# Miku Desktop (Windows + Linux, один код)

Запуск: `npm install && npm start`. Сборка: `npm run dist` (Windows → portable/NSIS .exe, Linux → .AppImage) или GitHub Actions (`.github/workflows/build-desktop.yml`).

- Наведи мышь на Мику — вокруг появится круговое меню. Клик по Мику — ввод. Перетаскивание — перемещение.
- Быстрый призыв: по умолчанию Ctrl+Alt+M (меняется в ⚙ Настройки → «Быстрый призыв»).
- API-ключ, провайдер, модель, характер, своя модель (miku-model JSON, см. MODEL_FORMAT.md) — в настройках.
- Linux: нужен композитор для прозрачности; на Wayland глобальные хоткеи могут не работать — используй иконку в трее.
