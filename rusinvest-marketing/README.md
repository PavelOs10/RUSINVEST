# RUSINVEST Marketing Site

Маркетинговый сайт платформы грузоперевозок RUSINVEST.

## Стек

- Next.js (App Router) + TypeScript
- Tailwind CSS
- SSR/SSG для публичных страниц

## Запуск

```bash
cd rusinvest-marketing
npm install
npm run dev
```

Сайт: http://localhost:3001

## Переменные окружения

Скопируйте `.env.example` в `.env.local` и заполните при необходимости:

- `BACKEND_API_URL` — прокси к бэкенду (orders, calculate, DaData, Bitrix leads)
- `DADATA_API_KEY` — только на сервере, не в клиенте
- `NEXT_PUBLIC_YANDEX_METRIKA_ID` — цели ym(...)
- `NEXT_PUBLIC_APP_LOGIN_URL` / `REGISTER` / `CABINET`

Без бэкенда сайт работает на демо-данных (mock).

## Страницы

- `/` — главная (hero, лента, калькулятор, преимущества, приложение)
- `/search` — поиск грузов + модалка регистрации
- `/perevozki-gruzov/[route]` — SEO-шаблон направлений + JSON-LD
