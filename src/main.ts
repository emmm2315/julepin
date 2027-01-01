import "./style.css";
import "./v6.css";
// 【P07–P09 专属样式模块】负责人：P07–P09 设计者（Apple Wallet 瓷白雕塑定稿样式，请勿移除）
import "./p07-p09-porcelain.css";
import "./forms";
if (/^\/(join|m\/)/.test(location.pathname)) import("./member");
else
  Promise.all([import("vue"), import("./Host.vue")]).then(([vue, app]) =>
    vue.createApp(app.default).mount("#app"),
  );
