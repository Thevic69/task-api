# Task API

API REST de tarefas com autenticação JWT, controle de acesso por role e rotação de refresh token.

**Stack:** Node.js, TypeScript, Fastify 5, Prisma 7, SQLite, Zod e Vitest.

## Instalação

Requer Node.js 22.12 ou superior.

```bash
git clone https://github.com/Thevic69/task-api.git
cd task-api
npm install                # também gera o Prisma Client
cp .env.example .env       # PowerShell: Copy-Item .env.example .env
```

Gere um segredo e coloque em `JWT_ACCESS_SECRET` no `.env`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Crie o banco e suba o servidor:

```bash
npm run db:migrate
npm run dev                # desenvolvimento
npm run build && npm start # produção
```

O servidor responde em `http://127.0.0.1:3000`.

## Variáveis de ambiente

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `DATABASE_URL` | sim | | Arquivo SQLite, no formato `file:./dev.db` |
| `JWT_ACCESS_SECRET` | sim | | Segredo do access token, mínimo de 32 caracteres |
| `HOST` | não | `127.0.0.1` | Endereço de escuta |
| `PORT` | não | `3000` | Porta |
| `RATE_LIMIT_MAX` | não | `10` | Requisições por janela em cadastro, login e refresh |
| `RATE_LIMIT_WINDOW_MS` | não | `900000` | Duração da janela em milissegundos |

A aplicação não inicia se uma variável obrigatória faltar ou for inválida.

## Endpoints

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/health` | público | Verificação de saúde |
| POST | `/auth/register` | público | Cadastro (`email`, `password` de 8 a 128 caracteres, `name`) |
| POST | `/auth/login` | público | Devolve access e refresh token |
| POST | `/auth/refresh` | refresh token | Rotaciona o refresh token |
| POST | `/auth/logout` | refresh token | Revoga a sessão |
| GET | `/auth/me` | autenticado | Perfil do usuário logado |
| POST | `/tasks` | autenticado | Cria tarefa |
| GET | `/tasks` | autenticado | Lista (`page`, `limit` até 100, `status`) |
| GET | `/tasks/:id` | dono ou admin | Consulta tarefa |
| PATCH | `/tasks/:id` | dono ou admin | Atualiza tarefa |
| DELETE | `/tasks/:id` | dono ou admin | Remove tarefa |
| GET | `/users` | admin | Lista usuários (`page`, `limit`) |
| GET | `/users/:id` | admin | Consulta usuário |
| PATCH | `/users/:id` | admin | Altera `name` ou `role` |
| DELETE | `/users/:id` | admin | Remove usuário e suas tarefas |

Campos de tarefa: `title` (1 a 200 caracteres), `description` (até 5000), `status` (`pending`, `in_progress`, `done`), `dueDate` (data ISO 8601 ou `null`) e `ownerId` (somente na criação; apenas admin pode indicar outro usuário).

Erros seguem o formato `{ "error": { "code": "...", "message": "..." } }`. Erros de validação incluem `details`.

## Exemplos de uso

Exemplos em Bash. Troque os valores entre `<>`.

```bash
API=http://127.0.0.1:3000

# Cadastro
curl -X POST $API/auth/register -H "content-type: application/json" \
  -d '{"email":"<email>","password":"<senha>","name":"<nome>"}'

# Login
curl -X POST $API/auth/login -H "content-type: application/json" \
  -d '{"email":"<email>","password":"<senha>"}'

# Criar tarefa
curl -X POST $API/tasks -H "authorization: Bearer <accessToken>" \
  -H "content-type: application/json" \
  -d '{"title":"Estudar JWT","dueDate":"2027-01-10T12:00:00Z"}'

# Listar com paginação e filtro
curl "$API/tasks?status=pending&page=1&limit=10" -H "authorization: Bearer <accessToken>"

# Renovar tokens
curl -X POST $API/auth/refresh -H "content-type: application/json" \
  -d '{"refreshToken":"<refreshToken>"}'

# Logout
curl -X POST $API/auth/logout -H "content-type: application/json" \
  -d '{"refreshToken":"<refreshToken>"}'
```

### Criar um administrador

O cadastro público sempre cria a role `user`. Para promover uma conta existente:

```bash
npm run make-admin -- <email>
```

## Segurança

- Senhas com hash argon2id.
- Access token JWT (HS256) válido por 15 minutos.
- Refresh token opaco válido por 7 dias, salvo no banco apenas como hash SHA-256.
- Cada refresh token só pode ser usado uma vez. O reuso revoga a sessão inteira.
- Sessão e role são conferidas no banco a cada requisição, então logout e rebaixamento valem na hora.
- Tarefa de outro usuário responde `404`, como uma inexistente.
- Entrada validada com schemas Zod estritos: campos desconhecidos são rejeitados.
- Rate limit em cadastro, login e refresh. O contador fica em memória, por processo.
- Erros internos não expõem detalhes na resposta.

## Testes

```bash
npm test           # testes de unidade e integração
npm run typecheck  # checagem de tipos
```

Cada arquivo de integração usa um banco SQLite temporário. Senhas e segredos dos testes são gerados em tempo de execução.
