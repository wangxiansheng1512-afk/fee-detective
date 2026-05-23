# FeeDetective — 亚马逊费用异常检测

自动检测亚马逊费用报告中的异常扣费和税务数据差异。帮助跨境卖家发现被多收的钱。

## 技术栈

- **运行时:** Node.js
- **框架:** Express
- **数据库:** SQLite (sql.js — 纯JS，无需原生依赖)
- **AI分析:** OpenAI GPT-4o-mini（可选）
- **邮件:** Resend（可选）

## 本地开发

```bash
npm install
cp .env.example .env
# 编辑 .env 配置你的密钥
npm start        # 或: npm run dev (使用 --watch)
```

服务运行在 `http://localhost:3002`

## 项目结构

```
fee-detective/
├── public/                  # 前端页面
│   ├── index.html          # 首页
│   ├── login.html          # 登录/注册
│   ├── dashboard.html      # 仪表盘
│   ├── upload.html         # 上传检测
│   └── report.html         # 报告查看
├── src/
│   ├── index.js            # Express 入口
│   ├── db.js               # 数据库层
│   ├── middleware.js        # JWT 认证
│   ├── routes/
│   │   ├── auth.js         # 登录注册
│   │   ├── api.js          # 上传/分析/报告
│   │   └── web.js          # 页面路由
│   └── services/
│       ├── analyzer.js     # 核心检测引擎
│       ├── parser.js       # CSV/Excel解析
│       ├── summarizer.js   # AI分析增强
│       ├── reporter.js     # HTML报告生成
│       └── email.js        # 邮件预警
├── data/                   # SQLite数据库
├── railway.json            # Railway部署配置
└── package.json
```

## API

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/auth/register` | 注册 |
| POST | `/auth/login` | 登录 |
| POST | `/auth/logout` | 退出 |
| GET | `/auth/me` | 当前用户 |
| POST | `/api/upload` | 上传并分析费用报告 |
| GET | `/api/reports` | 报告列表 |
| GET | `/api/reports/:id` | 报告详情 |
| GET | `/api/reports/:id/download` | 下载HTML报告 |
| GET | `/api/alerts` | 预警列表 |
| GET | `/api/stats` | 仪表盘统计 |

## 部署（Railway）

```bash
# 1. 推送到 GitHub
git remote add origin <你的仓库URL>
git push -u origin main

# 2. 在 Railway 连接 GitHub 仓库
#    Railway 自动检测 Node.js — 无需配置

# 3. 在 Railway 仪表盘设置环境变量:
#    JWT_SECRET, OPENAI_API_KEY（可选）, RESEND_API_KEY（可选）, SITE_URL

# 4. Railway 每次推送自动部署
```

## 支持的检测类型

1. **费用类别缺失检测** — 检查报告中是否缺少应有的费用项目
2. **异常大额费用检测** — 发现远超平均水平的费用
3. **税务报送差异检测** — 比对涉税报告中费用是否被低估
4. **费用冲抵模式检测** — 发现正负数抵消的异常模式
5. **异常入账检测** — 发现本应是支出的类别中出现入账
