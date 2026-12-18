# Krishna UI — Sub-Repo Scope Guard
- Parent project root: `D:\Karthikeyan\Projects\Krishna Sweets` (also read `..\..\AGENTS.md` and `..\..\.agent\rules\ui-design-standards.md`).
- Permitted edit path for frontend: `D:\Karthikeyan\Projects\Krishna Sweets\UI\krishna` ONLY.
- Permitted edit path for backend: `D:\Karthikeyan\Projects\Krishna Sweets\API\krishna_api` ONLY.
- Permitted path for SQL scripts: `D:\Karthikeyan\Projects\Krishna Sweets\Database` ONLY (never mutate DB directly).
- **Local-Only Rule:** Connect ONLY to local API (`http://localhost:5153`) and local DB (`Data Source=./;Database=krishna;User Id=sa;Password=123`). NEVER connect to or switch to any cloud API or cloud database server.
- **External Paths:** NEVER inspect or modify any other folder unless the user explicitly gives permission and path; even then, external inspection is **strictly READ-ONLY** (never modify external files).
- Always reply in Tanglish (Latin script only).
