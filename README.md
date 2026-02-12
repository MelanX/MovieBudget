# 🎬 Movie Budget

Movie Budget is a small self-hosted web app to track your movie watching and spending.

You log:
- new movies you watch
- rewatches
- movie purchases

The app keeps a running balance so you can see how your movie hobby affects your budget. It adds money to the budget 
when you watch or rewatch a movie. It's used for fixing my problem to buy too many movies.

Simple. Private. Self-hosted.

---

## ✨ Features

- Track watched movies & purchases
- Automatic budget calculation
- Configurable default values
- Data stored in a simple file
- Mobile friendly
- Runs with Docker

---

## 🚀 Run with Docker

```bash
docker compose up -d --build
```

Open http://localhost:3000

## ⚙️ Configuration

You can change defaults using environment variables:

- DEFAULT_NEW_DELTA (default: 10)
- DEFAULT_REWATCH_DELTA (default: 5)
- DEFAULT_MONTHLY_DELTA (default: 15, set to 0 to disable monthly addition)
- DEFAULT_CURRENCY (default: EUR)
- DATA_DIR (default: /data)
- PORT (default: 3000)

## 💾 Data

All entries are stored in:
`data/history.jsonl`
One JSON entry per line.

## 🛠 Development

Frontend:
```bash
npm start
```

Backend:
```bash
npm run server
```
