import { boot } from "./app.js?v=2026112804";
import { toast } from "./util.js?v=2026112804";

boot().catch((error) => toast(error.message || "页面启动失败"));
