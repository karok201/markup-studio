# Markup Studio

Локальный редактор текстов с живым превью под три разметки: **Markdown**, **Jira wiki** и **Redmine (Textile)**.
Один процесс на Bun отдает UI, HTTP API и MCP-сервер. Тексты хранятся обычными markdown-файлами в `data/docs`.

Адрес: `https://markup-studio.babichenko.local`

Оформление в духе PlantUML-редактора: тёплая бумажная палитра, тёмно-зелёные акценты, slab-заголовки, панель карточек слева, редактор с нумерацией строк и сетка-холст под превью.

## Запуск

### Docker

```bash
docker compose up -d --build
open https://markup-studio.babichenko.local
```

Логи: `docker compose logs -f`. Остановка: `docker compose down`.

После изменения кода пересобери образ: `docker compose up -d --build`.

OrbStack публикует контейнер по домену `markup-studio.babichenko.local`: браузер открывает его по HTTPS, а порт на хосте не публикуется. Кастомные домены OrbStack поддерживает только в зоне `.local`, поэтому здесь не `.dev`. MCP-клиенты ходят на `http://markup-studio.babichenko.local/mcp`: это HTTP, потому что Bun и Node не доверяют локальному CA OrbStack.

Папка `./data` монтируется внутрь, поэтому тексты остаются на хосте. По умолчанию контейнер работает от UID/GID `501:20`; если на другой машине они другие, задай `DOCKER_UID` и `DOCKER_GID` перед `docker compose up`. Домен меняется в labels сервиса в `docker-compose.yml`.

Если запускать через Docker Desktop, а не OrbStack, кастомного домена не будет: добавь в compose `ports: ["127.0.0.1:18770:18770"]` и открывай `http://127.0.0.1:18770`.

### Локально без Docker

Для разработки:

```bash
bun install
bun start          # http://127.0.0.1:18770
bun run dev        # то же с перезагрузкой при правках
bun test
```

### Автозапуск при входе в macOS

```bash
./scripts/install-launchagent.sh
```

Скрипт ставит LaunchAgent `local.markup-studio`. При входе он поднимает OrbStack или Docker Desktop, ждет демон и выполняет `docker compose up -d`. Контейнер с `restart: unless-stopped` переживает падения. Данные в `./data` не удаляются.

Удалить автозапуск и остановить контейнер:

```bash
./scripts/uninstall-launchagent.sh
```

Переменные окружения: `PORT` (внутренний, `18770`), `HOST` (`0.0.0.0` в контейнере), `BASE_URL` (`https://markup-studio.babichenko.local`), `DATA_DIR` (`/app/data/docs`).

## Как пользоваться

- Список текстов скрыт по умолчанию: кнопка «Тексты» в шапке или `⌘B`. Состояние панели запоминается.
- В центре текст, сверху заголовок и переключатель типа разметки.
- Справа живое превью в стилистике выбранной системы.
- Границу между текстом и превью можно тянуть мышью; двойной клик сбрасывает 50/50. Ширина запоминается. С клавиатуры: стрелки, `Home`/`End`, `Enter`.
- Изменения сохраняются автоматически через ~1.2 секунды после паузы; `⌘S` сохраняет сразу.
- Черновик дублируется в `localStorage`, так что закрытая вкладка не теряет текст.

Ссылки:

- `/p/<id>` - чистое превью без редактора, эту ссылку кидает агент.
- `/raw/<id>` - исходный текст как `text/plain`.
- `/?doc=<id>` - открыть текст в редакторе.

Горячие клавиши: `⌘S` сохранить, `⌘B` свернуть список, `⌘↩` открыть превью, `⌘⌥N` новый текст.

## Типы разметки

| Тип      | Что поддерживается                                                                 |
| -------- | ---------------------------------------------------------------------------------- |
| `md`     | Markdown + GFM-таблицы, task lists, raw HTML, ссылки                                |
| `jira`   | Jira wiki: `h1.`-`h6.`, `*bold*`, `_italic_`, `{{code}}`, `{code}`, `{noformat}`, `{quote}`, `{panel}`, `\|\|table\|\|`, списки, ссылки |
| `redmine`| Textile: `h2.`, `*bold*`, `_italic_`, `@code@`, `bc.`, таблицы `\|_.`              |

В Redmine по умолчанию включен Textile. Если инстанс настроен на Markdown, переключи `Textile / MD` в тулбаре (выбор запоминается).

При переключении типа текст конвертируется автоматически: Jira wiki ↔ Markdown ↔ Textile. Конвертация не 1:1: панели и цитаты Jira становятся цитатами, часть оформления может потеряться. После переключения проверь разметку; в тосте есть `Отменить` (пока текст не изменен).

Превью приближает целевую систему, но не гарантирует пиксельного совпадения: финальную разметку всегда проверяй вставкой в Jira или Redmine.

## MCP

Endpoint: `http://markup-studio.babichenko.local/mcp` (streamable HTTP, JSON-ответы, без сессий).

| Инструмент        | Что делает                                                        |
| ----------------- | ----------------------------------------------------------------- |
| `create_document` | создать текст: `{ type, content, title? }`, вернет `url` на превью |
| `update_document` | заменить `content`, `title` или `type` по `id`                     |
| `get_document`    | прочитать текст: `raw` или `rendered`                              |
| `list_documents`  | список с фильтром `type`, `query`, `limit`                         |
| `delete_document` | удалить текст по `id`                                              |

Агенту достаточно вызвать `create_document` и отдать пользователю поле `url`.

### OpenCode

`~/.config/opencode/opencode.json`:

```json
{
  "mcp": {
    "servers": {
      "markup-studio": {
        "type": "remote",
        "url": "http://markup-studio.babichenko.local/mcp"
      }
    }
  }
}
```

### Codex

`~/.codex/config.toml`:

```toml
[mcp_servers.markup-studio]
url = "http://markup-studio.babichenko.local/mcp"
startup_timeout_sec = 45
tool_timeout_sec = 120
```

## HTTP API

Базовый URL: `https://markup-studio.babichenko.local`.

| Метод  | Путь                | Назначение                       |
| ------ | ------------------- | -------------------------------- |
| GET    | `/api/docs`         | список, `?query=&type=&limit=`    |
| POST   | `/api/docs`         | создать                          |
| GET    | `/api/docs/:id`     | прочитать                        |
| PUT    | `/api/docs/:id`     | обновить                         |
| DELETE | `/api/docs/:id`     | удалить                          |
| POST   | `/api/preview`      | отрендерить без сохранения       |
| GET    | `/health`           | проверка живости                 |

## Хранение

`data/docs/<id>.md`, метаданные в YAML-подобном frontmatter:

```markdown
---
id: e596b61195
title: "Отчет по релизу"
type: jira
created: 2026-12-09T08:33:21.028Z
updated: 2026-12-09T08:33:21.028Z
---
h2. Суть

Текст отчета.
```

- Тексты лежат локально в `data/docs` и не коммитятся в этот репозиторий: `data/docs/*.md` в `.gitignore`.
- Файлы можно читать и править любым редактором, агенту они тоже доступны напрямую.
- Поиск - регистронезависимая подстрока по заголовку и содержимому.
- Если нужна история версий текстов, сними игнор в `.gitignore` и веди приватный форк.

## Ограничения

- Наружу порт не публикуется: доступ только через локальный OrbStack-домен, авторизации нет.
- Картинки и вложения не загружаются, поддерживаются только внешние ссылки.
- Версии одного текста внутри UI не ведутся.
- Jira-рендер не покрывает макросы (`{toc}`, `{jira}`, `{include}`) и emoticons вроде `(/)`.

## Лицензии

Шрифт Roboto Slab распространяется по Apache License 2.0. Текст лицензии и атрибуция лежат в `assets/fonts`.
