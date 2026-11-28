import { boot } from "./app.js?v=2026112807";
import { toast } from "./util.js?v=2026112807";

boot().catch((error) => toast(error.message || "页面启动失败"));
