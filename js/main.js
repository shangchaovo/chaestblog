import { boot } from "./app.js?v=2026112803";
import { toast } from "./util.js?v=2026112803";

boot().catch((error) => toast(error.message || "页面启动失败"));
