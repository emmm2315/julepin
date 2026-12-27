import "./style.css";
import "./v6.css";
import "./forms";
if (/^\/(join|m\/)/.test(location.pathname)) import("./member");
else
  Promise.all([import("vue"), import("./Host.vue")]).then(([vue, app]) =>
    vue.createApp(app.default).mount("#app"),
  );
