const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../routes.js"), "utf8");
vm.runInNewContext(source + `
  const request = {url:"http://localhost:8080/api/orders", method:"GET"};
  assert.equal(Object.keys(PROJECTS).length, 0);
  assert.equal(identify(request).project, "");
  const project = {name:"orders", hosts:"", ports:"8080", prefixes:"/api", field:"code", expected:"200"};
  PROJECTS = compileProjects([project]);
  assert.equal(identify(request).project, "orders");
  assert.ok(businessError("orders",{code:500}));
  assert.ok(!businessError("orders",{code:200}));
  PROJECTS = compileProjects([{...project, enabled:false}]);
  assert.equal(identify(request).project, "");
`, {assert, URL});
