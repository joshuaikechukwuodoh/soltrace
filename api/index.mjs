// node_modules/hono/dist/compose.js
var compose = (middleware, onError, onNotFound) => {
  return (context, next) => {
    let index = -1;
    return dispatch(0);
    async function dispatch(i) {
      if (i <= index) {
        throw new Error("next() called multiple times");
      }
      index = i;
      let res;
      let isError = false;
      let handler;
      if (middleware[i]) {
        handler = middleware[i][0][0];
        context.req.routeIndex = i;
      } else {
        handler = i === middleware.length && next || undefined;
      }
      if (handler) {
        try {
          res = await handler(context, () => dispatch(i + 1));
        } catch (err) {
          if (err instanceof Error && onError) {
            context.error = err;
            res = await onError(err, context);
            isError = true;
          } else {
            throw err;
          }
        }
      } else {
        if (context.finalized === false && onNotFound) {
          res = await onNotFound(context);
        }
      }
      if (res && (context.finalized === false || isError)) {
        context.res = res;
      }
      return context;
    }
  };
};

// node_modules/hono/dist/utils/body.js
var parseBody = async (request, options = /* @__PURE__ */ Object.create(null)) => {
  const { all = false, dot = false } = options;
  const headers = request instanceof HonoRequest ? request.raw.headers : request.headers;
  const contentType = headers.get("Content-Type");
  if (contentType?.startsWith("multipart/form-data") || contentType?.startsWith("application/x-www-form-urlencoded")) {
    return parseFormData(request, { all, dot });
  }
  return {};
};
async function parseFormData(request, options) {
  const formData = await request.formData();
  if (formData) {
    return convertFormDataToBodyData(formData, options);
  }
  return {};
}
function convertFormDataToBodyData(formData, options) {
  const form = /* @__PURE__ */ Object.create(null);
  formData.forEach((value, key) => {
    const shouldParseAllValues = options.all || key.endsWith("[]");
    if (!shouldParseAllValues) {
      form[key] = value;
    } else {
      handleParsingAllValues(form, key, value);
    }
  });
  if (options.dot) {
    Object.entries(form).forEach(([key, value]) => {
      const shouldParseDotValues = key.includes(".");
      if (shouldParseDotValues) {
        handleParsingNestedValues(form, key, value);
        delete form[key];
      }
    });
  }
  return form;
}
var handleParsingAllValues = (form, key, value) => {
  if (form[key] !== undefined) {
    if (Array.isArray(form[key])) {
      form[key].push(value);
    } else {
      form[key] = [form[key], value];
    }
  } else {
    form[key] = value;
  }
};
var handleParsingNestedValues = (form, key, value) => {
  let nestedForm = form;
  const keys = key.split(".");
  keys.forEach((key2, index) => {
    if (index === keys.length - 1) {
      nestedForm[key2] = value;
    } else {
      if (!nestedForm[key2] || typeof nestedForm[key2] !== "object" || Array.isArray(nestedForm[key2]) || nestedForm[key2] instanceof File) {
        nestedForm[key2] = /* @__PURE__ */ Object.create(null);
      }
      nestedForm = nestedForm[key2];
    }
  });
};

// node_modules/hono/dist/utils/url.js
var splitPath = (path) => {
  const paths = path.split("/");
  if (paths[0] === "") {
    paths.shift();
  }
  return paths;
};
var splitRoutingPath = (routePath) => {
  const { groups, path } = extractGroupsFromPath(routePath);
  const paths = splitPath(path);
  return replaceGroupMarks(paths, groups);
};
var extractGroupsFromPath = (path) => {
  const groups = [];
  path = path.replace(/\{[^}]+\}/g, (match, index) => {
    const mark = `@${index}`;
    groups.push([mark, match]);
    return mark;
  });
  return { groups, path };
};
var replaceGroupMarks = (paths, groups) => {
  for (let i = groups.length - 1;i >= 0; i--) {
    const [mark] = groups[i];
    for (let j = paths.length - 1;j >= 0; j--) {
      if (paths[j].includes(mark)) {
        paths[j] = paths[j].replace(mark, groups[i][1]);
        break;
      }
    }
  }
  return paths;
};
var patternCache = {};
var getPattern = (label, next) => {
  if (label === "*") {
    return "*";
  }
  const match = label.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
  if (match) {
    const cacheKey = `${label}#${next}`;
    if (!patternCache[cacheKey]) {
      if (match[2]) {
        patternCache[cacheKey] = next && next[0] !== ":" && next[0] !== "*" ? [cacheKey, match[1], new RegExp(`^${match[2]}(?=/${next})`)] : [label, match[1], new RegExp(`^${match[2]}$`)];
      } else {
        patternCache[cacheKey] = [label, match[1], true];
      }
    }
    return patternCache[cacheKey];
  }
  return null;
};
var tryDecode = (str, decoder) => {
  try {
    return decoder(str);
  } catch {
    return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, (match) => {
      try {
        return decoder(match);
      } catch {
        return match;
      }
    });
  }
};
var tryDecodeURI = (str) => tryDecode(str, decodeURI);
var getPath = (request) => {
  const url = request.url;
  const start = url.indexOf("/", 8);
  let i = start;
  for (;i < url.length; i++) {
    const charCode = url.charCodeAt(i);
    if (charCode === 37) {
      const queryIndex = url.indexOf("?", i);
      const path = url.slice(start, queryIndex === -1 ? undefined : queryIndex);
      return tryDecodeURI(path.includes("%25") ? path.replace(/%25/g, "%2525") : path);
    } else if (charCode === 63) {
      break;
    }
  }
  return url.slice(start, i);
};
var getPathNoStrict = (request) => {
  const result = getPath(request);
  return result.length > 1 && result.at(-1) === "/" ? result.slice(0, -1) : result;
};
var mergePath = (base, sub, ...rest) => {
  if (rest.length) {
    sub = mergePath(sub, ...rest);
  }
  return `${base?.[0] === "/" ? "" : "/"}${base}${sub === "/" ? "" : `${base?.at(-1) === "/" ? "" : "/"}${sub?.[0] === "/" ? sub.slice(1) : sub}`}`;
};
var checkOptionalParameter = (path) => {
  if (path.charCodeAt(path.length - 1) !== 63 || !path.includes(":")) {
    return null;
  }
  const segments = path.split("/");
  const results = [];
  let basePath = "";
  segments.forEach((segment) => {
    if (segment !== "" && !/\:/.test(segment)) {
      basePath += "/" + segment;
    } else if (/\:/.test(segment)) {
      if (/\?/.test(segment)) {
        if (results.length === 0 && basePath === "") {
          results.push("/");
        } else {
          results.push(basePath);
        }
        const optionalSegment = segment.replace("?", "");
        basePath += "/" + optionalSegment;
        results.push(basePath);
      } else {
        basePath += "/" + segment;
      }
    }
  });
  return results.filter((v, i, a) => a.indexOf(v) === i);
};
var _decodeURI = (value) => {
  if (!/[%+]/.test(value)) {
    return value;
  }
  if (value.indexOf("+") !== -1) {
    value = value.replace(/\+/g, " ");
  }
  return value.indexOf("%") !== -1 ? decodeURIComponent_(value) : value;
};
var _getQueryParam = (url, key, multiple) => {
  let encoded;
  if (!multiple && key && !/[%+]/.test(key)) {
    let keyIndex2 = url.indexOf(`?${key}`, 8);
    if (keyIndex2 === -1) {
      keyIndex2 = url.indexOf(`&${key}`, 8);
    }
    while (keyIndex2 !== -1) {
      const trailingKeyCode = url.charCodeAt(keyIndex2 + key.length + 1);
      if (trailingKeyCode === 61) {
        const valueIndex = keyIndex2 + key.length + 2;
        const endIndex = url.indexOf("&", valueIndex);
        return _decodeURI(url.slice(valueIndex, endIndex === -1 ? undefined : endIndex));
      } else if (trailingKeyCode == 38 || isNaN(trailingKeyCode)) {
        return "";
      }
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    encoded = /[%+]/.test(url);
    if (!encoded) {
      return;
    }
  }
  const results = {};
  encoded ??= /[%+]/.test(url);
  let keyIndex = url.indexOf("?", 8);
  while (keyIndex !== -1) {
    const nextKeyIndex = url.indexOf("&", keyIndex + 1);
    let valueIndex = url.indexOf("=", keyIndex);
    if (valueIndex > nextKeyIndex && nextKeyIndex !== -1) {
      valueIndex = -1;
    }
    let name = url.slice(keyIndex + 1, valueIndex === -1 ? nextKeyIndex === -1 ? undefined : nextKeyIndex : valueIndex);
    if (encoded) {
      name = _decodeURI(name);
    }
    keyIndex = nextKeyIndex;
    if (name === "") {
      continue;
    }
    let value;
    if (valueIndex === -1) {
      value = "";
    } else {
      value = url.slice(valueIndex + 1, nextKeyIndex === -1 ? undefined : nextKeyIndex);
      if (encoded) {
        value = _decodeURI(value);
      }
    }
    if (multiple) {
      if (!(results[name] && Array.isArray(results[name]))) {
        results[name] = [];
      }
      results[name].push(value);
    } else {
      results[name] ??= value;
    }
  }
  return key ? results[key] : results;
};
var getQueryParam = _getQueryParam;
var getQueryParams = (url, key) => {
  return _getQueryParam(url, key, true);
};
var decodeURIComponent_ = decodeURIComponent;

// node_modules/hono/dist/request.js
var tryDecodeURIComponent = (str) => tryDecode(str, decodeURIComponent_);
var HonoRequest = class {
  raw;
  #validatedData;
  #matchResult;
  routeIndex = 0;
  path;
  bodyCache = {};
  constructor(request, path = "/", matchResult = [[]]) {
    this.raw = request;
    this.path = path;
    this.#matchResult = matchResult;
    this.#validatedData = {};
  }
  param(key) {
    return key ? this.#getDecodedParam(key) : this.#getAllDecodedParams();
  }
  #getDecodedParam(key) {
    const paramKey = this.#matchResult[0][this.routeIndex][1][key];
    const param = this.#getParamValue(paramKey);
    return param ? /\%/.test(param) ? tryDecodeURIComponent(param) : param : undefined;
  }
  #getAllDecodedParams() {
    const decoded = {};
    const keys = Object.keys(this.#matchResult[0][this.routeIndex][1]);
    for (const key of keys) {
      const value = this.#getParamValue(this.#matchResult[0][this.routeIndex][1][key]);
      if (value && typeof value === "string") {
        decoded[key] = /\%/.test(value) ? tryDecodeURIComponent(value) : value;
      }
    }
    return decoded;
  }
  #getParamValue(paramKey) {
    return this.#matchResult[1] ? this.#matchResult[1][paramKey] : paramKey;
  }
  query(key) {
    return getQueryParam(this.url, key);
  }
  queries(key) {
    return getQueryParams(this.url, key);
  }
  header(name) {
    if (name) {
      return this.raw.headers.get(name) ?? undefined;
    }
    const headerData = {};
    this.raw.headers.forEach((value, key) => {
      headerData[key] = value;
    });
    return headerData;
  }
  async parseBody(options) {
    return this.bodyCache.parsedBody ??= await parseBody(this, options);
  }
  #cachedBody = (key) => {
    const { bodyCache, raw } = this;
    const cachedBody = bodyCache[key];
    if (cachedBody) {
      return cachedBody;
    }
    const anyCachedKey = Object.keys(bodyCache)[0];
    if (anyCachedKey) {
      return bodyCache[anyCachedKey].then((body) => {
        if (anyCachedKey === "json") {
          body = JSON.stringify(body);
        }
        return new Response(body)[key]();
      });
    }
    return bodyCache[key] = raw[key]();
  };
  json() {
    return this.#cachedBody("json");
  }
  text() {
    return this.#cachedBody("text");
  }
  arrayBuffer() {
    return this.#cachedBody("arrayBuffer");
  }
  blob() {
    return this.#cachedBody("blob");
  }
  formData() {
    return this.#cachedBody("formData");
  }
  addValidatedData(target, data) {
    this.#validatedData[target] = data;
  }
  valid(target) {
    return this.#validatedData[target];
  }
  get url() {
    return this.raw.url;
  }
  get method() {
    return this.raw.method;
  }
  get matchedRoutes() {
    return this.#matchResult[0].map(([[, route]]) => route);
  }
  get routePath() {
    return this.#matchResult[0].map(([[, route]]) => route)[this.routeIndex].path;
  }
};

// node_modules/hono/dist/utils/html.js
var HtmlEscapedCallbackPhase = {
  Stringify: 1,
  BeforeStream: 2,
  Stream: 3
};
var raw = (value, callbacks) => {
  const escapedString = new String(value);
  escapedString.isEscaped = true;
  escapedString.callbacks = callbacks;
  return escapedString;
};
var resolveCallback = async (str, phase, preserveCallbacks, context, buffer) => {
  if (typeof str === "object" && !(str instanceof String)) {
    if (!(str instanceof Promise)) {
      str = str.toString();
    }
    if (str instanceof Promise) {
      str = await str;
    }
  }
  const callbacks = str.callbacks;
  if (!callbacks?.length) {
    return Promise.resolve(str);
  }
  if (buffer) {
    buffer[0] += str;
  } else {
    buffer = [str];
  }
  const resStr = Promise.all(callbacks.map((c) => c({ phase, buffer, context }))).then((res) => Promise.all(res.filter(Boolean).map((str2) => resolveCallback(str2, phase, false, context, buffer))).then(() => buffer[0]));
  if (preserveCallbacks) {
    return raw(await resStr, callbacks);
  } else {
    return resStr;
  }
};

// node_modules/hono/dist/context.js
var TEXT_PLAIN = "text/plain; charset=UTF-8";
var setHeaders = (headers, map = {}) => {
  for (const key of Object.keys(map)) {
    headers.set(key, map[key]);
  }
  return headers;
};
var Context = class {
  #rawRequest;
  #req;
  env = {};
  #var;
  finalized = false;
  error;
  #status = 200;
  #executionCtx;
  #headers;
  #preparedHeaders;
  #res;
  #isFresh = true;
  #layout;
  #renderer;
  #notFoundHandler;
  #matchResult;
  #path;
  constructor(req, options) {
    this.#rawRequest = req;
    if (options) {
      this.#executionCtx = options.executionCtx;
      this.env = options.env;
      this.#notFoundHandler = options.notFoundHandler;
      this.#path = options.path;
      this.#matchResult = options.matchResult;
    }
  }
  get req() {
    this.#req ??= new HonoRequest(this.#rawRequest, this.#path, this.#matchResult);
    return this.#req;
  }
  get event() {
    if (this.#executionCtx && "respondWith" in this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no FetchEvent");
    }
  }
  get executionCtx() {
    if (this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no ExecutionContext");
    }
  }
  get res() {
    this.#isFresh = false;
    return this.#res ||= new Response("404 Not Found", { status: 404 });
  }
  set res(_res) {
    this.#isFresh = false;
    if (this.#res && _res) {
      try {
        for (const [k, v] of this.#res.headers.entries()) {
          if (k === "content-type") {
            continue;
          }
          if (k === "set-cookie") {
            const cookies = this.#res.headers.getSetCookie();
            _res.headers.delete("set-cookie");
            for (const cookie of cookies) {
              _res.headers.append("set-cookie", cookie);
            }
          } else {
            _res.headers.set(k, v);
          }
        }
      } catch (e) {
        if (e instanceof TypeError && e.message.includes("immutable")) {
          this.res = new Response(_res.body, {
            headers: _res.headers,
            status: _res.status
          });
          return;
        } else {
          throw e;
        }
      }
    }
    this.#res = _res;
    this.finalized = true;
  }
  render = (...args) => {
    this.#renderer ??= (content) => this.html(content);
    return this.#renderer(...args);
  };
  setLayout = (layout) => this.#layout = layout;
  getLayout = () => this.#layout;
  setRenderer = (renderer) => {
    this.#renderer = renderer;
  };
  header = (name, value, options) => {
    if (value === undefined) {
      if (this.#headers) {
        this.#headers.delete(name);
      } else if (this.#preparedHeaders) {
        delete this.#preparedHeaders[name.toLocaleLowerCase()];
      }
      if (this.finalized) {
        this.res.headers.delete(name);
      }
      return;
    }
    if (options?.append) {
      if (!this.#headers) {
        this.#isFresh = false;
        this.#headers = new Headers(this.#preparedHeaders);
        this.#preparedHeaders = {};
      }
      this.#headers.append(name, value);
    } else {
      if (this.#headers) {
        this.#headers.set(name, value);
      } else {
        this.#preparedHeaders ??= {};
        this.#preparedHeaders[name.toLowerCase()] = value;
      }
    }
    if (this.finalized) {
      if (options?.append) {
        this.res.headers.append(name, value);
      } else {
        this.res.headers.set(name, value);
      }
    }
  };
  status = (status) => {
    this.#isFresh = false;
    this.#status = status;
  };
  set = (key, value) => {
    this.#var ??= /* @__PURE__ */ new Map;
    this.#var.set(key, value);
  };
  get = (key) => {
    return this.#var ? this.#var.get(key) : undefined;
  };
  get var() {
    if (!this.#var) {
      return {};
    }
    return Object.fromEntries(this.#var);
  }
  #newResponse(data, arg, headers) {
    if (this.#isFresh && !headers && !arg && this.#status === 200) {
      return new Response(data, {
        headers: this.#preparedHeaders
      });
    }
    if (arg && typeof arg !== "number") {
      const header = new Headers(arg.headers);
      if (this.#headers) {
        this.#headers.forEach((v, k) => {
          if (k === "set-cookie") {
            header.append(k, v);
          } else {
            header.set(k, v);
          }
        });
      }
      const headers2 = setHeaders(header, this.#preparedHeaders);
      return new Response(data, {
        headers: headers2,
        status: arg.status ?? this.#status
      });
    }
    const status = typeof arg === "number" ? arg : this.#status;
    this.#preparedHeaders ??= {};
    this.#headers ??= new Headers;
    setHeaders(this.#headers, this.#preparedHeaders);
    if (this.#res) {
      this.#res.headers.forEach((v, k) => {
        if (k === "set-cookie") {
          this.#headers?.append(k, v);
        } else {
          this.#headers?.set(k, v);
        }
      });
      setHeaders(this.#headers, this.#preparedHeaders);
    }
    headers ??= {};
    for (const [k, v] of Object.entries(headers)) {
      if (typeof v === "string") {
        this.#headers.set(k, v);
      } else {
        this.#headers.delete(k);
        for (const v2 of v) {
          this.#headers.append(k, v2);
        }
      }
    }
    return new Response(data, {
      status,
      headers: this.#headers
    });
  }
  newResponse = (...args) => this.#newResponse(...args);
  body = (data, arg, headers) => {
    return typeof arg === "number" ? this.#newResponse(data, arg, headers) : this.#newResponse(data, arg);
  };
  text = (text, arg, headers) => {
    if (!this.#preparedHeaders) {
      if (this.#isFresh && !headers && !arg) {
        return new Response(text);
      }
      this.#preparedHeaders = {};
    }
    this.#preparedHeaders["content-type"] = TEXT_PLAIN;
    if (typeof arg === "number") {
      return this.#newResponse(text, arg, headers);
    }
    return this.#newResponse(text, arg);
  };
  json = (object, arg, headers) => {
    const body = JSON.stringify(object);
    this.#preparedHeaders ??= {};
    this.#preparedHeaders["content-type"] = "application/json";
    return typeof arg === "number" ? this.#newResponse(body, arg, headers) : this.#newResponse(body, arg);
  };
  html = (html, arg, headers) => {
    this.#preparedHeaders ??= {};
    this.#preparedHeaders["content-type"] = "text/html; charset=UTF-8";
    if (typeof html === "object") {
      return resolveCallback(html, HtmlEscapedCallbackPhase.Stringify, false, {}).then((html2) => {
        return typeof arg === "number" ? this.#newResponse(html2, arg, headers) : this.#newResponse(html2, arg);
      });
    }
    return typeof arg === "number" ? this.#newResponse(html, arg, headers) : this.#newResponse(html, arg);
  };
  redirect = (location, status) => {
    this.#headers ??= new Headers;
    this.#headers.set("Location", String(location));
    return this.newResponse(null, status ?? 302);
  };
  notFound = () => {
    this.#notFoundHandler ??= () => new Response;
    return this.#notFoundHandler(this);
  };
};

// node_modules/hono/dist/router.js
var METHOD_NAME_ALL = "ALL";
var METHOD_NAME_ALL_LOWERCASE = "all";
var METHODS = ["get", "post", "put", "delete", "options", "patch"];
var MESSAGE_MATCHER_IS_ALREADY_BUILT = "Can not add a route since the matcher is already built.";
var UnsupportedPathError = class extends Error {
};

// node_modules/hono/dist/utils/constants.js
var COMPOSED_HANDLER = "__COMPOSED_HANDLER";

// node_modules/hono/dist/hono-base.js
var notFoundHandler = (c) => {
  return c.text("404 Not Found", 404);
};
var errorHandler = (err, c) => {
  if ("getResponse" in err) {
    return err.getResponse();
  }
  console.error(err);
  return c.text("Internal Server Error", 500);
};
var Hono = class {
  get;
  post;
  put;
  delete;
  options;
  patch;
  all;
  on;
  use;
  router;
  getPath;
  _basePath = "/";
  #path = "/";
  routes = [];
  constructor(options = {}) {
    const allMethods = [...METHODS, METHOD_NAME_ALL_LOWERCASE];
    allMethods.forEach((method) => {
      this[method] = (args1, ...args) => {
        if (typeof args1 === "string") {
          this.#path = args1;
        } else {
          this.#addRoute(method, this.#path, args1);
        }
        args.forEach((handler) => {
          this.#addRoute(method, this.#path, handler);
        });
        return this;
      };
    });
    this.on = (method, path, ...handlers) => {
      for (const p of [path].flat()) {
        this.#path = p;
        for (const m of [method].flat()) {
          handlers.map((handler) => {
            this.#addRoute(m.toUpperCase(), this.#path, handler);
          });
        }
      }
      return this;
    };
    this.use = (arg1, ...handlers) => {
      if (typeof arg1 === "string") {
        this.#path = arg1;
      } else {
        this.#path = "*";
        handlers.unshift(arg1);
      }
      handlers.forEach((handler) => {
        this.#addRoute(METHOD_NAME_ALL, this.#path, handler);
      });
      return this;
    };
    const { strict, ...optionsWithoutStrict } = options;
    Object.assign(this, optionsWithoutStrict);
    this.getPath = strict ?? true ? options.getPath ?? getPath : getPathNoStrict;
  }
  #clone() {
    const clone = new Hono({
      router: this.router,
      getPath: this.getPath
    });
    clone.routes = this.routes;
    return clone;
  }
  #notFoundHandler = notFoundHandler;
  errorHandler = errorHandler;
  route(path, app) {
    const subApp = this.basePath(path);
    app.routes.map((r) => {
      let handler;
      if (app.errorHandler === errorHandler) {
        handler = r.handler;
      } else {
        handler = async (c, next) => (await compose([], app.errorHandler)(c, () => r.handler(c, next))).res;
        handler[COMPOSED_HANDLER] = r.handler;
      }
      subApp.#addRoute(r.method, r.path, handler);
    });
    return this;
  }
  basePath(path) {
    const subApp = this.#clone();
    subApp._basePath = mergePath(this._basePath, path);
    return subApp;
  }
  onError = (handler) => {
    this.errorHandler = handler;
    return this;
  };
  notFound = (handler) => {
    this.#notFoundHandler = handler;
    return this;
  };
  mount(path, applicationHandler, options) {
    let replaceRequest;
    let optionHandler;
    if (options) {
      if (typeof options === "function") {
        optionHandler = options;
      } else {
        optionHandler = options.optionHandler;
        replaceRequest = options.replaceRequest;
      }
    }
    const getOptions = optionHandler ? (c) => {
      const options2 = optionHandler(c);
      return Array.isArray(options2) ? options2 : [options2];
    } : (c) => {
      let executionContext = undefined;
      try {
        executionContext = c.executionCtx;
      } catch {}
      return [c.env, executionContext];
    };
    replaceRequest ||= (() => {
      const mergedPath = mergePath(this._basePath, path);
      const pathPrefixLength = mergedPath === "/" ? 0 : mergedPath.length;
      return (request) => {
        const url = new URL(request.url);
        url.pathname = url.pathname.slice(pathPrefixLength) || "/";
        return new Request(url, request);
      };
    })();
    const handler = async (c, next) => {
      const res = await applicationHandler(replaceRequest(c.req.raw), ...getOptions(c));
      if (res) {
        return res;
      }
      await next();
    };
    this.#addRoute(METHOD_NAME_ALL, mergePath(path, "*"), handler);
    return this;
  }
  #addRoute(method, path, handler) {
    method = method.toUpperCase();
    path = mergePath(this._basePath, path);
    const r = { path, method, handler };
    this.router.add(method, path, [handler, r]);
    this.routes.push(r);
  }
  #handleError(err, c) {
    if (err instanceof Error) {
      return this.errorHandler(err, c);
    }
    throw err;
  }
  #dispatch(request, executionCtx, env, method) {
    if (method === "HEAD") {
      return (async () => new Response(null, await this.#dispatch(request, executionCtx, env, "GET")))();
    }
    const path = this.getPath(request, { env });
    const matchResult = this.router.match(method, path);
    const c = new Context(request, {
      path,
      matchResult,
      env,
      executionCtx,
      notFoundHandler: this.#notFoundHandler
    });
    if (matchResult[0].length === 1) {
      let res;
      try {
        res = matchResult[0][0][0][0](c, async () => {
          c.res = await this.#notFoundHandler(c);
        });
      } catch (err) {
        return this.#handleError(err, c);
      }
      return res instanceof Promise ? res.then((resolved) => resolved || (c.finalized ? c.res : this.#notFoundHandler(c))).catch((err) => this.#handleError(err, c)) : res ?? this.#notFoundHandler(c);
    }
    const composed = compose(matchResult[0], this.errorHandler, this.#notFoundHandler);
    return (async () => {
      try {
        const context = await composed(c);
        if (!context.finalized) {
          throw new Error("Context is not finalized. Did you forget to return a Response object or `await next()`?");
        }
        return context.res;
      } catch (err) {
        return this.#handleError(err, c);
      }
    })();
  }
  fetch = (request, ...rest) => {
    return this.#dispatch(request, rest[1], rest[0], request.method);
  };
  request = (input, requestInit, Env, executionCtx) => {
    if (input instanceof Request) {
      return this.fetch(requestInit ? new Request(input, requestInit) : input, Env, executionCtx);
    }
    input = input.toString();
    return this.fetch(new Request(/^https?:\/\//.test(input) ? input : `http://localhost${mergePath("/", input)}`, requestInit), Env, executionCtx);
  };
  fire = () => {
    addEventListener("fetch", (event) => {
      event.respondWith(this.#dispatch(event.request, event, undefined, event.request.method));
    });
  };
};

// node_modules/hono/dist/router/reg-exp-router/node.js
var LABEL_REG_EXP_STR = "[^/]+";
var ONLY_WILDCARD_REG_EXP_STR = ".*";
var TAIL_WILDCARD_REG_EXP_STR = "(?:|/.*)";
var PATH_ERROR = Symbol();
var regExpMetaChars = new Set(".\\+*[^]$()");
function compareKey(a, b) {
  if (a.length === 1) {
    return b.length === 1 ? a < b ? -1 : 1 : -1;
  }
  if (b.length === 1) {
    return 1;
  }
  if (a === ONLY_WILDCARD_REG_EXP_STR || a === TAIL_WILDCARD_REG_EXP_STR) {
    return 1;
  } else if (b === ONLY_WILDCARD_REG_EXP_STR || b === TAIL_WILDCARD_REG_EXP_STR) {
    return -1;
  }
  if (a === LABEL_REG_EXP_STR) {
    return 1;
  } else if (b === LABEL_REG_EXP_STR) {
    return -1;
  }
  return a.length === b.length ? a < b ? -1 : 1 : b.length - a.length;
}
var Node = class {
  #index;
  #varIndex;
  #children = /* @__PURE__ */ Object.create(null);
  insert(tokens, index, paramMap, context, pathErrorCheckOnly) {
    if (tokens.length === 0) {
      if (this.#index !== undefined) {
        throw PATH_ERROR;
      }
      if (pathErrorCheckOnly) {
        return;
      }
      this.#index = index;
      return;
    }
    const [token, ...restTokens] = tokens;
    const pattern = token === "*" ? restTokens.length === 0 ? ["", "", ONLY_WILDCARD_REG_EXP_STR] : ["", "", LABEL_REG_EXP_STR] : token === "/*" ? ["", "", TAIL_WILDCARD_REG_EXP_STR] : token.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
    let node;
    if (pattern) {
      const name = pattern[1];
      let regexpStr = pattern[2] || LABEL_REG_EXP_STR;
      if (name && pattern[2]) {
        regexpStr = regexpStr.replace(/^\((?!\?:)(?=[^)]+\)$)/, "(?:");
        if (/\((?!\?:)/.test(regexpStr)) {
          throw PATH_ERROR;
        }
      }
      node = this.#children[regexpStr];
      if (!node) {
        if (Object.keys(this.#children).some((k) => k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR)) {
          throw PATH_ERROR;
        }
        if (pathErrorCheckOnly) {
          return;
        }
        node = this.#children[regexpStr] = new Node;
        if (name !== "") {
          node.#varIndex = context.varIndex++;
        }
      }
      if (!pathErrorCheckOnly && name !== "") {
        paramMap.push([name, node.#varIndex]);
      }
    } else {
      node = this.#children[token];
      if (!node) {
        if (Object.keys(this.#children).some((k) => k.length > 1 && k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR)) {
          throw PATH_ERROR;
        }
        if (pathErrorCheckOnly) {
          return;
        }
        node = this.#children[token] = new Node;
      }
    }
    node.insert(restTokens, index, paramMap, context, pathErrorCheckOnly);
  }
  buildRegExpStr() {
    const childKeys = Object.keys(this.#children).sort(compareKey);
    const strList = childKeys.map((k) => {
      const c = this.#children[k];
      return (typeof c.#varIndex === "number" ? `(${k})@${c.#varIndex}` : regExpMetaChars.has(k) ? `\\${k}` : k) + c.buildRegExpStr();
    });
    if (typeof this.#index === "number") {
      strList.unshift(`#${this.#index}`);
    }
    if (strList.length === 0) {
      return "";
    }
    if (strList.length === 1) {
      return strList[0];
    }
    return "(?:" + strList.join("|") + ")";
  }
};

// node_modules/hono/dist/router/reg-exp-router/trie.js
var Trie = class {
  #context = { varIndex: 0 };
  #root = new Node;
  insert(path, index, pathErrorCheckOnly) {
    const paramAssoc = [];
    const groups = [];
    for (let i = 0;; ) {
      let replaced = false;
      path = path.replace(/\{[^}]+\}/g, (m) => {
        const mark = `@\\${i}`;
        groups[i] = [mark, m];
        i++;
        replaced = true;
        return mark;
      });
      if (!replaced) {
        break;
      }
    }
    const tokens = path.match(/(?::[^\/]+)|(?:\/\*$)|./g) || [];
    for (let i = groups.length - 1;i >= 0; i--) {
      const [mark] = groups[i];
      for (let j = tokens.length - 1;j >= 0; j--) {
        if (tokens[j].indexOf(mark) !== -1) {
          tokens[j] = tokens[j].replace(mark, groups[i][1]);
          break;
        }
      }
    }
    this.#root.insert(tokens, index, paramAssoc, this.#context, pathErrorCheckOnly);
    return paramAssoc;
  }
  buildRegExp() {
    let regexp = this.#root.buildRegExpStr();
    if (regexp === "") {
      return [/^$/, [], []];
    }
    let captureIndex = 0;
    const indexReplacementMap = [];
    const paramReplacementMap = [];
    regexp = regexp.replace(/#(\d+)|@(\d+)|\.\*\$/g, (_, handlerIndex, paramIndex) => {
      if (handlerIndex !== undefined) {
        indexReplacementMap[++captureIndex] = Number(handlerIndex);
        return "$()";
      }
      if (paramIndex !== undefined) {
        paramReplacementMap[Number(paramIndex)] = ++captureIndex;
        return "";
      }
      return "";
    });
    return [new RegExp(`^${regexp}`), indexReplacementMap, paramReplacementMap];
  }
};

// node_modules/hono/dist/router/reg-exp-router/router.js
var emptyParam = [];
var nullMatcher = [/^$/, [], /* @__PURE__ */ Object.create(null)];
var wildcardRegExpCache = /* @__PURE__ */ Object.create(null);
function buildWildcardRegExp(path) {
  return wildcardRegExpCache[path] ??= new RegExp(path === "*" ? "" : `^${path.replace(/\/\*$|([.\\+*[^\]$()])/g, (_, metaChar) => metaChar ? `\\${metaChar}` : "(?:|/.*)")}$`);
}
function clearWildcardRegExpCache() {
  wildcardRegExpCache = /* @__PURE__ */ Object.create(null);
}
function buildMatcherFromPreprocessedRoutes(routes) {
  const trie = new Trie;
  const handlerData = [];
  if (routes.length === 0) {
    return nullMatcher;
  }
  const routesWithStaticPathFlag = routes.map((route) => [!/\*|\/:/.test(route[0]), ...route]).sort(([isStaticA, pathA], [isStaticB, pathB]) => isStaticA ? 1 : isStaticB ? -1 : pathA.length - pathB.length);
  const staticMap = /* @__PURE__ */ Object.create(null);
  for (let i = 0, j = -1, len = routesWithStaticPathFlag.length;i < len; i++) {
    const [pathErrorCheckOnly, path, handlers] = routesWithStaticPathFlag[i];
    if (pathErrorCheckOnly) {
      staticMap[path] = [handlers.map(([h]) => [h, /* @__PURE__ */ Object.create(null)]), emptyParam];
    } else {
      j++;
    }
    let paramAssoc;
    try {
      paramAssoc = trie.insert(path, j, pathErrorCheckOnly);
    } catch (e) {
      throw e === PATH_ERROR ? new UnsupportedPathError(path) : e;
    }
    if (pathErrorCheckOnly) {
      continue;
    }
    handlerData[j] = handlers.map(([h, paramCount]) => {
      const paramIndexMap = /* @__PURE__ */ Object.create(null);
      paramCount -= 1;
      for (;paramCount >= 0; paramCount--) {
        const [key, value] = paramAssoc[paramCount];
        paramIndexMap[key] = value;
      }
      return [h, paramIndexMap];
    });
  }
  const [regexp, indexReplacementMap, paramReplacementMap] = trie.buildRegExp();
  for (let i = 0, len = handlerData.length;i < len; i++) {
    for (let j = 0, len2 = handlerData[i].length;j < len2; j++) {
      const map = handlerData[i][j]?.[1];
      if (!map) {
        continue;
      }
      const keys = Object.keys(map);
      for (let k = 0, len3 = keys.length;k < len3; k++) {
        map[keys[k]] = paramReplacementMap[map[keys[k]]];
      }
    }
  }
  const handlerMap = [];
  for (const i in indexReplacementMap) {
    handlerMap[i] = handlerData[indexReplacementMap[i]];
  }
  return [regexp, handlerMap, staticMap];
}
function findMiddleware(middleware, path) {
  if (!middleware) {
    return;
  }
  for (const k of Object.keys(middleware).sort((a, b) => b.length - a.length)) {
    if (buildWildcardRegExp(k).test(path)) {
      return [...middleware[k]];
    }
  }
  return;
}
var RegExpRouter = class {
  name = "RegExpRouter";
  #middleware;
  #routes;
  constructor() {
    this.#middleware = { [METHOD_NAME_ALL]: /* @__PURE__ */ Object.create(null) };
    this.#routes = { [METHOD_NAME_ALL]: /* @__PURE__ */ Object.create(null) };
  }
  add(method, path, handler) {
    const middleware = this.#middleware;
    const routes = this.#routes;
    if (!middleware || !routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    if (!middleware[method]) {
      [middleware, routes].forEach((handlerMap) => {
        handlerMap[method] = /* @__PURE__ */ Object.create(null);
        Object.keys(handlerMap[METHOD_NAME_ALL]).forEach((p) => {
          handlerMap[method][p] = [...handlerMap[METHOD_NAME_ALL][p]];
        });
      });
    }
    if (path === "/*") {
      path = "*";
    }
    const paramCount = (path.match(/\/:/g) || []).length;
    if (/\*$/.test(path)) {
      const re = buildWildcardRegExp(path);
      if (method === METHOD_NAME_ALL) {
        Object.keys(middleware).forEach((m) => {
          middleware[m][path] ||= findMiddleware(middleware[m], path) || findMiddleware(middleware[METHOD_NAME_ALL], path) || [];
        });
      } else {
        middleware[method][path] ||= findMiddleware(middleware[method], path) || findMiddleware(middleware[METHOD_NAME_ALL], path) || [];
      }
      Object.keys(middleware).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          Object.keys(middleware[m]).forEach((p) => {
            re.test(p) && middleware[m][p].push([handler, paramCount]);
          });
        }
      });
      Object.keys(routes).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          Object.keys(routes[m]).forEach((p) => re.test(p) && routes[m][p].push([handler, paramCount]));
        }
      });
      return;
    }
    const paths = checkOptionalParameter(path) || [path];
    for (let i = 0, len = paths.length;i < len; i++) {
      const path2 = paths[i];
      Object.keys(routes).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          routes[m][path2] ||= [
            ...findMiddleware(middleware[m], path2) || findMiddleware(middleware[METHOD_NAME_ALL], path2) || []
          ];
          routes[m][path2].push([handler, paramCount - len + i + 1]);
        }
      });
    }
  }
  match(method, path) {
    clearWildcardRegExpCache();
    const matchers = this.#buildAllMatchers();
    this.match = (method2, path2) => {
      const matcher = matchers[method2] || matchers[METHOD_NAME_ALL];
      const staticMatch = matcher[2][path2];
      if (staticMatch) {
        return staticMatch;
      }
      const match = path2.match(matcher[0]);
      if (!match) {
        return [[], emptyParam];
      }
      const index = match.indexOf("", 1);
      return [matcher[1][index], match];
    };
    return this.match(method, path);
  }
  #buildAllMatchers() {
    const matchers = /* @__PURE__ */ Object.create(null);
    Object.keys(this.#routes).concat(Object.keys(this.#middleware)).forEach((method) => {
      matchers[method] ||= this.#buildMatcher(method);
    });
    this.#middleware = this.#routes = undefined;
    return matchers;
  }
  #buildMatcher(method) {
    const routes = [];
    let hasOwnRoute = method === METHOD_NAME_ALL;
    [this.#middleware, this.#routes].forEach((r) => {
      const ownRoute = r[method] ? Object.keys(r[method]).map((path) => [path, r[method][path]]) : [];
      if (ownRoute.length !== 0) {
        hasOwnRoute ||= true;
        routes.push(...ownRoute);
      } else if (method !== METHOD_NAME_ALL) {
        routes.push(...Object.keys(r[METHOD_NAME_ALL]).map((path) => [path, r[METHOD_NAME_ALL][path]]));
      }
    });
    if (!hasOwnRoute) {
      return null;
    } else {
      return buildMatcherFromPreprocessedRoutes(routes);
    }
  }
};

// node_modules/hono/dist/router/smart-router/router.js
var SmartRouter = class {
  name = "SmartRouter";
  #routers = [];
  #routes = [];
  constructor(init) {
    this.#routers = init.routers;
  }
  add(method, path, handler) {
    if (!this.#routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    this.#routes.push([method, path, handler]);
  }
  match(method, path) {
    if (!this.#routes) {
      throw new Error("Fatal error");
    }
    const routers = this.#routers;
    const routes = this.#routes;
    const len = routers.length;
    let i = 0;
    let res;
    for (;i < len; i++) {
      const router = routers[i];
      try {
        for (let i2 = 0, len2 = routes.length;i2 < len2; i2++) {
          router.add(...routes[i2]);
        }
        res = router.match(method, path);
      } catch (e) {
        if (e instanceof UnsupportedPathError) {
          continue;
        }
        throw e;
      }
      this.match = router.match.bind(router);
      this.#routers = [router];
      this.#routes = undefined;
      break;
    }
    if (i === len) {
      throw new Error("Fatal error");
    }
    this.name = `SmartRouter + ${this.activeRouter.name}`;
    return res;
  }
  get activeRouter() {
    if (this.#routes || this.#routers.length !== 1) {
      throw new Error("No active router has been determined yet.");
    }
    return this.#routers[0];
  }
};

// node_modules/hono/dist/router/trie-router/node.js
var emptyParams = /* @__PURE__ */ Object.create(null);
var Node2 = class {
  #methods;
  #children;
  #patterns;
  #order = 0;
  #params = emptyParams;
  constructor(method, handler, children) {
    this.#children = children || /* @__PURE__ */ Object.create(null);
    this.#methods = [];
    if (method && handler) {
      const m = /* @__PURE__ */ Object.create(null);
      m[method] = { handler, possibleKeys: [], score: 0 };
      this.#methods = [m];
    }
    this.#patterns = [];
  }
  insert(method, path, handler) {
    this.#order = ++this.#order;
    let curNode = this;
    const parts = splitRoutingPath(path);
    const possibleKeys = [];
    for (let i = 0, len = parts.length;i < len; i++) {
      const p = parts[i];
      const nextP = parts[i + 1];
      const pattern = getPattern(p, nextP);
      const key = Array.isArray(pattern) ? pattern[0] : p;
      if (Object.keys(curNode.#children).includes(key)) {
        curNode = curNode.#children[key];
        const pattern2 = getPattern(p, nextP);
        if (pattern2) {
          possibleKeys.push(pattern2[1]);
        }
        continue;
      }
      curNode.#children[key] = new Node2;
      if (pattern) {
        curNode.#patterns.push(pattern);
        possibleKeys.push(pattern[1]);
      }
      curNode = curNode.#children[key];
    }
    const m = /* @__PURE__ */ Object.create(null);
    const handlerSet = {
      handler,
      possibleKeys: possibleKeys.filter((v, i, a) => a.indexOf(v) === i),
      score: this.#order
    };
    m[method] = handlerSet;
    curNode.#methods.push(m);
    return curNode;
  }
  #getHandlerSets(node, method, nodeParams, params) {
    const handlerSets = [];
    for (let i = 0, len = node.#methods.length;i < len; i++) {
      const m = node.#methods[i];
      const handlerSet = m[method] || m[METHOD_NAME_ALL];
      const processedSet = {};
      if (handlerSet !== undefined) {
        handlerSet.params = /* @__PURE__ */ Object.create(null);
        handlerSets.push(handlerSet);
        if (nodeParams !== emptyParams || params && params !== emptyParams) {
          for (let i2 = 0, len2 = handlerSet.possibleKeys.length;i2 < len2; i2++) {
            const key = handlerSet.possibleKeys[i2];
            const processed = processedSet[handlerSet.score];
            handlerSet.params[key] = params?.[key] && !processed ? params[key] : nodeParams[key] ?? params?.[key];
            processedSet[handlerSet.score] = true;
          }
        }
      }
    }
    return handlerSets;
  }
  search(method, path) {
    const handlerSets = [];
    this.#params = emptyParams;
    const curNode = this;
    let curNodes = [curNode];
    const parts = splitPath(path);
    const curNodesQueue = [];
    for (let i = 0, len = parts.length;i < len; i++) {
      const part = parts[i];
      const isLast = i === len - 1;
      const tempNodes = [];
      for (let j = 0, len2 = curNodes.length;j < len2; j++) {
        const node = curNodes[j];
        const nextNode = node.#children[part];
        if (nextNode) {
          nextNode.#params = node.#params;
          if (isLast) {
            if (nextNode.#children["*"]) {
              handlerSets.push(...this.#getHandlerSets(nextNode.#children["*"], method, node.#params));
            }
            handlerSets.push(...this.#getHandlerSets(nextNode, method, node.#params));
          } else {
            tempNodes.push(nextNode);
          }
        }
        for (let k = 0, len3 = node.#patterns.length;k < len3; k++) {
          const pattern = node.#patterns[k];
          const params = node.#params === emptyParams ? {} : { ...node.#params };
          if (pattern === "*") {
            const astNode = node.#children["*"];
            if (astNode) {
              handlerSets.push(...this.#getHandlerSets(astNode, method, node.#params));
              astNode.#params = params;
              tempNodes.push(astNode);
            }
            continue;
          }
          if (part === "") {
            continue;
          }
          const [key, name, matcher] = pattern;
          const child = node.#children[key];
          const restPathString = parts.slice(i).join("/");
          if (matcher instanceof RegExp) {
            const m = matcher.exec(restPathString);
            if (m) {
              params[name] = m[0];
              handlerSets.push(...this.#getHandlerSets(child, method, node.#params, params));
              if (Object.keys(child.#children).length) {
                child.#params = params;
                const componentCount = m[0].match(/\//)?.length ?? 0;
                const targetCurNodes = curNodesQueue[componentCount] ||= [];
                targetCurNodes.push(child);
              }
              continue;
            }
          }
          if (matcher === true || matcher.test(part)) {
            params[name] = part;
            if (isLast) {
              handlerSets.push(...this.#getHandlerSets(child, method, params, node.#params));
              if (child.#children["*"]) {
                handlerSets.push(...this.#getHandlerSets(child.#children["*"], method, params, node.#params));
              }
            } else {
              child.#params = params;
              tempNodes.push(child);
            }
          }
        }
      }
      curNodes = tempNodes.concat(curNodesQueue.shift() ?? []);
    }
    if (handlerSets.length > 1) {
      handlerSets.sort((a, b) => {
        return a.score - b.score;
      });
    }
    return [handlerSets.map(({ handler, params }) => [handler, params])];
  }
};

// node_modules/hono/dist/router/trie-router/router.js
var TrieRouter = class {
  name = "TrieRouter";
  #node;
  constructor() {
    this.#node = new Node2;
  }
  add(method, path, handler) {
    const results = checkOptionalParameter(path);
    if (results) {
      for (let i = 0, len = results.length;i < len; i++) {
        this.#node.insert(method, results[i], handler);
      }
      return;
    }
    this.#node.insert(method, path, handler);
  }
  match(method, path) {
    return this.#node.search(method, path);
  }
};

// node_modules/hono/dist/hono.js
var Hono2 = class extends Hono {
  constructor(options = {}) {
    super(options);
    this.router = options.router ?? new SmartRouter({
      routers: [new RegExpRouter, new TrieRouter]
    });
  }
};

// src/solana/clusters.ts
var CLUSTERS = {
  devnet: {
    id: "devnet",
    label: "Solana Devnet (Free)",
    rpcUrl: "https://api.devnet.solana.com",
    explorerParam: "?cluster=devnet"
  },
  testnet: {
    id: "testnet",
    label: "Solana Testnet",
    rpcUrl: "https://api.testnet.solana.com",
    explorerParam: "?cluster=testnet"
  },
  "mainnet-beta": {
    id: "mainnet-beta",
    label: "Solana Mainnet-Beta (Read-only)",
    rpcUrl: "https://api.mainnet-beta.solana.com",
    explorerParam: ""
  }
};
function isClusterId(value) {
  return value === "devnet" || value === "testnet" || value === "mainnet-beta";
}
function resolveRpcUrl(cluster, customRpcUrl) {
  if (!customRpcUrl || !customRpcUrl.trim()) {
    return CLUSTERS[cluster].rpcUrl;
  }
  let parsed;
  try {
    parsed = new URL(customRpcUrl.trim());
  } catch {
    throw new Error("Invalid custom RPC URL format.");
  }
  const isHttps = parsed.protocol === "https:";
  const isLocalHttp = parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
  if (!isHttps && !isLocalHttp) {
    throw new Error("Custom RPC URL must use https:// (or http://localhost for local validator).");
  }
  return parsed.toString();
}
function getExplorerTxUrl(signature, cluster) {
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}${CLUSTERS[cluster].explorerParam}`;
}

// src/solana/advisor.ts
var COMPUTE_BUDGET_ID = "ComputeBudget111111111111111111111111111111";
function analyzeComputeOptimization(params) {
  const tips = [];
  const { computeUnitsConsumed, version, instructions, trace, status } = params;
  const hasComputeBudget = instructions.some((ix) => ix.programId === COMPUTE_BUDGET_ID);
  const recommendedCu = Math.max(5000, Math.ceil(computeUnitsConsumed * 1.15));
  if (status === "success" && computeUnitsConsumed > 0) {
    if (!hasComputeBudget && computeUnitsConsumed < 150000) {
      const savedBudget = 200000 - recommendedCu;
      tips.push({
        severity: "warn",
        title: `Missing ComputeBudget Limit (Over-Allocating ~${savedBudget.toLocaleString()} CU)`,
        detail: `Without SetComputeUnitLimit, Solana reserves the default 200,000 CU per instruction. Setting ComputeBudgetProgram.setComputeUnitLimit({ units: ${recommendedCu.toLocaleString()} }) improves block-packing priority and lowers priority-fee costs.`
      });
    } else if (hasComputeBudget) {
      tips.push({
        severity: "good",
        title: "ComputeBudget Program Configured",
        detail: `Transaction explicitly manages compute budget. Consumed ${computeUnitsConsumed.toLocaleString()} CU; safe 15% headroom target is ${recommendedCu.toLocaleString()} CU.`
      });
    }
    if (computeUnitsConsumed > 140000) {
      tips.push({
        severity: "warn",
        title: "High Compute-Unit Consumption (>70% of Default 200k Limit)",
        detail: "Consider requesting a higher CU limit (up to 1,400,000 CU) or reducing inner CPI calls / serialization loops to prevent ComputationalBudgetExceeded under worst-case inputs."
      });
    }
  }
  if (version === "legacy" && instructions.length >= 4) {
    tips.push({
      severity: "info",
      title: "Upgrade Candidate: Legacy Transaction → Versioned (v0)",
      detail: "This transaction uses the legacy format. Migrating to VersionedTransaction (v0) unlocks Address Lookup Tables (ALTs), shrinking transaction byte size and supporting more accounts."
    });
  }
  if (trace.maxDepth >= 3) {
    tips.push({
      severity: "info",
      title: `Deep CPI Nesting Detected (Depth ${trace.maxDepth} of 4 Max)`,
      detail: "Solana enforces a strict maximum CPI call depth of 4. Keep an eye on nested token/AMM invocations to avoid CallDepth failures."
    });
  }
  if (tips.length === 0) {
    tips.push({
      severity: "good",
      title: "Execution Profile Looks Lean",
      detail: `Low CPI depth (${trace.maxDepth}) and clean instruction footprint (${instructions.length} instruction(s)).`
    });
  }
  return tips;
}

// src/solana/programs.ts
var KNOWN_PROGRAMS = {
  "11111111111111111111111111111111": { name: "System Program", category: "native" },
  ComputeBudget111111111111111111111111111111: { name: "Compute Budget", category: "native" },
  Vote111111111111111111111111111111111111111: { name: "Vote Program", category: "native" },
  Stake11111111111111111111111111111111111111: { name: "Stake Program", category: "native" },
  Config1111111111111111111111111111111111111: { name: "Config Program", category: "native" },
  AddressLookupTab1e1111111111111111111111111: { name: "Address Lookup Table", category: "native" },
  BPFLoaderUpgradeab1e11111111111111111111111: { name: "BPF Upgradeable Loader", category: "native" },
  Ed25519SigVerify111111111111111111111111111: { name: "Ed25519 SigVerify", category: "native" },
  KeccakSecp256k11111111111111111111111111111: { name: "Secp256k1 SigVerify", category: "native" },
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: { name: "SPL Token", category: "spl" },
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: { name: "SPL Token-2022", category: "spl" },
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: { name: "Associated Token Account", category: "spl" },
  MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: { name: "SPL Memo v2", category: "spl" },
  Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo: { name: "SPL Memo v1", category: "spl" },
  namesLPneVptA9Z5rqUDD9tMTWEJwofgaYwp8cawRkX: { name: "Solana Name Service", category: "spl" },
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: { name: "Jupiter v6 Aggregator", category: "defi" },
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": { name: "Raydium AMM v4", category: "defi" },
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: { name: "Raydium CLMM", category: "defi" },
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: { name: "Meteora DLMM", category: "defi" },
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: { name: "Meteora Dynamic Pools", category: "defi" },
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: { name: "Orca Whirlpool", category: "defi" },
  KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD: { name: "Kamino Lending", category: "defi" },
  dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH: { name: "Drift Protocol", category: "defi" },
  PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY: { name: "Phoenix DEX", category: "defi" },
  MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD: { name: "Marinade Finance", category: "defi" },
  metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s: { name: "Metaplex Token Metadata", category: "nft" },
  CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d: { name: "Metaplex Core", category: "nft" },
  BGUMAp9Gq7iTEuizy4pqaxsTyUCBK68MDfK752saRPUY: { name: "Metaplex Bubblegum (cNFT)", category: "nft" },
  T1pyyaTNZsKv2WcRAB8oVnk93mLJw2XzjtVYqCsaHqt: { name: "Jito Tip Payment", category: "infra" },
  pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT: { name: "Pyth Price Oracle", category: "infra" }
};
function getProgramInfo(programId) {
  const entry = KNOWN_PROGRAMS[programId];
  if (entry) {
    return {
      id: programId,
      name: entry.name,
      category: entry.category,
      verified: true
    };
  }
  return {
    id: programId,
    name: `${programId.slice(0, 4)}...${programId.slice(-4)}`,
    category: "unknown",
    verified: false
  };
}

// src/solana/errors.ts
var TOP_LEVEL_ERRORS = {
  AccountNotFound: {
    title: "Fee Payer Account Not Found",
    explanation: "The fee-payer account does not exist on-chain (0 SOL balance), so the Solana runtime cannot deduct the transaction fee.",
    suggestion: "Fund the fee-payer wallet with SOL (on Devnet, request free SOL from the Solana faucet or `solana airdrop 1`)."
  },
  InsufficientFundsForFee: {
    title: "Insufficient SOL for Transaction Fee",
    explanation: "The fee-payer account exists, but does not have enough lamports to cover the base fee + priority fee.",
    suggestion: "Top up the fee payer with SOL or reduce the ComputeBudget priority fee (`SetComputeUnitPrice`)."
  },
  BlockhashNotFound: {
    title: "Expired or Unknown Recent Blockhash",
    explanation: "The transaction's `recentBlockhash` is older than ~150 blocks (~60–90 seconds) or belongs to a different cluster.",
    suggestion: "Fetch a fresh blockhash via `getLatestBlockhash('confirmed')` right before signing and simulating."
  },
  AlreadyProcessed: {
    title: "Transaction Already Processed",
    explanation: "An identical transaction signature with the same recent blockhash was already executed.",
    suggestion: "Fetch a new recent blockhash or change instruction data (e.g., add a unique Memo nonce) if sending again."
  },
  InsufficientFundsForRent: {
    title: "Insufficient Lamports for Rent Exemption",
    explanation: "A post-transaction account balance dropped below the minimum rent-exempt threshold without reaching 0 lamports.",
    suggestion: "Leave at least the rent-exempt minimum (~0.00089 SOL for a 0-byte account) or transfer the entire remaining balance."
  },
  AccountInUse: {
    title: "Account Locked / In Use",
    explanation: "Two instructions or parallel transactions attempted to write-lock the same account simultaneously.",
    suggestion: "Retry the transaction or avoid duplicate writable account references."
  },
  AccountLoadedTwice: {
    title: "Duplicate Account Loaded",
    explanation: "The same public key appears more than once in the transaction's account keys or lookup tables.",
    suggestion: "Deduplicate account keys before compiling the transaction message."
  },
  MaxLoadedAccountsDataSizeExceeded: {
    title: "Loaded Accounts Data Size Exceeded (64 MB Limit)",
    explanation: "The total byte size of accounts referenced by this transaction exceeded the runtime limit.",
    suggestion: "Reduce the number of large accounts loaded or split the operation across two transactions."
  }
};
var INSTRUCTION_ERROR_STRINGS = {
  InsufficientFunds: {
    title: "Insufficient Funds in Instruction",
    explanation: "An account inside this instruction did not have enough lamports or token balance to complete the transfer or debit.",
    suggestion: "Verify the source account's SOL/token balance before submitting, and account for rent-exemption minimums."
  },
  MissingRequiredSignature: {
    title: "Missing Required Signer",
    explanation: "The program expected an account to be marked as a signer (`isSigner: true`), but it did not sign.",
    suggestion: "Ensure the authority/owner keypair is included in `signers` and marked as a signer in the instruction AccountMeta."
  },
  InvalidAccountData: {
    title: "Invalid Account Data",
    explanation: "The program could not deserialize the account bytes into the expected layout or discriminator.",
    suggestion: "Check that you passed the right account address (e.g., token account vs. wallet address, or initialized PDA)."
  },
  UninitializedAccount: {
    title: "Uninitialized Account",
    explanation: "The program tried to read an account that has not been created/initialized yet.",
    suggestion: "Add an initialization instruction (such as `createAssociatedTokenAccountInstruction`) earlier in the transaction."
  },
  AccountAlreadyInitialized: {
    title: "Account Already Initialized",
    explanation: "The instruction attempted to initialize an account or PDA that already exists on-chain.",
    suggestion: "Check if the account exists first (or use `createAssociatedTokenAccountIdempotentInstruction` for ATAs)."
  },
  PrivilegeEscalation: {
    title: "CPI Privilege Escalation Denied",
    explanation: "A Cross-Program Invocation (CPI) tried to elevate an account to writable or signer when it was not marked as such in the outer transaction.",
    suggestion: "Mark the account as `isWritable: true` / `isSigner: true` in the parent instruction, or sign with `invoke_signed` for PDAs."
  },
  ComputationalBudgetExceeded: {
    title: "Compute Unit (CU) Budget Exceeded",
    explanation: "Execution ran out of compute units before the instruction finished.",
    suggestion: "Prepend `ComputeBudgetProgram.setComputeUnitLimit({ units: ... })` (up to 1,400,000 CU) or optimize program loops/CPIs."
  },
  ProgramFailedToComplete: {
    title: "Program Failed to Complete (Panic / CU / Stack Overflow)",
    explanation: "The BPF program aborted unexpectedly — most commonly due to running out of Compute Units, a Rust panic, or exceeding the 4 KB stack frame limit.",
    suggestion: "Check the execution logs right before failure; increase ComputeBudget limit or box large structs in Rust (`Box<Account<...>>`)."
  },
  InvalidSeeds: {
    title: "Invalid PDA Seeds",
    explanation: "The derived Program Derived Address (PDA) does not match the seeds and bump supplied.",
    suggestion: "Verify exact seed byte order, string encoding, and canonical bump used by `findProgramAddressSync`."
  },
  IncorrectProgramId: {
    title: "Incorrect Program ID / Owner",
    explanation: "An account passed to the instruction is not owned by the expected program.",
    suggestion: "Confirm you are passing the right program ID (e.g., SPL Token vs. Token-2022) and valid account addresses."
  },
  InvalidInstructionData: {
    title: "Invalid Instruction Data",
    explanation: "The program rejected the serialized instruction arguments or discriminator.",
    suggestion: "Verify the instruction schema/IDL, integer widths (u64 vs u32), and Borsh serialization order."
  },
  NotEnoughAccountKeys: {
    title: "Not Enough Account Keys",
    explanation: "Fewer accounts were supplied to the instruction than the program requires.",
    suggestion: "Check the program IDL/docs and include every required account (including System/Rent/Token programs)."
  }
};
var SYSTEM_CUSTOM_ERRORS = {
  0: {
    title: "System Program: Account Already In Use",
    explanation: "Attempted to create a new account at an address that already has lamports or data.",
    suggestion: "Use a fresh keypair/PDA or check if the account is already initialized before calling `createAccount`."
  },
  1: {
    title: "System Program: Insufficient Lamports",
    explanation: "The source account does not have enough SOL to cover the transfer amount (or would drop below rent-exemption).",
    suggestion: "Lower the transfer amount, fund the sender wallet, or leave enough SOL for fees and rent."
  }
};
var SPL_TOKEN_ERRORS = {
  0: {
    title: "SPL Token: Not Rent Exempt",
    explanation: "Lamport balance is below the rent-exempt threshold for a token account or mint.",
    suggestion: "Fund the account with `getMinimumBalanceForRentExemptAccount` lamports."
  },
  1: {
    title: "SPL Token: Insufficient Token Balance",
    explanation: "The source token account does not hold enough tokens for this transfer or burn.",
    suggestion: "Check the token balance and decimals (e.g., 6 decimals for USDC means 1 USDC = 1,000,000 raw units)."
  },
  2: {
    title: "SPL Token: Invalid Mint",
    explanation: "The supplied mint address is not a valid SPL Token Mint account.",
    suggestion: "Verify the token mint address and ensure you are using the right cluster (Devnet vs. Mainnet)."
  },
  3: {
    title: "SPL Token: Mint Mismatch",
    explanation: "Source and destination token accounts belong to different token mints.",
    suggestion: "Ensure both Associated Token Accounts (ATAs) are derived for the exact same token mint."
  },
  4: {
    title: "SPL Token: Owner Mismatch",
    explanation: "The signer does not match the owner/delegate of the source token account.",
    suggestion: "Sign with the token account's owner wallet or approve a delegate first."
  },
  9: {
    title: "SPL Token: Uninitialized State",
    explanation: "The token account or mint has not been initialized.",
    suggestion: "Create the Associated Token Account (ATA) before transferring tokens to it."
  },
  17: {
    title: "SPL Token: Account Frozen",
    explanation: "This token account is frozen by the mint's freeze authority and cannot transfer tokens.",
    suggestion: "The mint's freeze authority must thaw the account before transfers are allowed."
  }
};
var ANCHOR_ERRORS = {
  100: {
    title: "Anchor 100: InstructionMissing",
    explanation: "An 8-byte Anchor instruction discriminator was not provided.",
    suggestion: "Ensure your instruction data starts with the 8-byte Anchor discriminator."
  },
  101: {
    title: "Anchor 101: InstructionFallbackNotFound",
    explanation: "The 8-byte discriminator did not match any instruction in the Anchor program.",
    suggestion: "Verify your client IDL matches the deployed program version on this cluster."
  },
  102: {
    title: "Anchor 102: InstructionDidNotDeserialize",
    explanation: "Anchor failed to Borsh-deserialize the instruction arguments.",
    suggestion: "Check argument types, optionals, and byte order against the program IDL."
  },
  2000: {
    title: "Anchor 2000: ConstraintMut",
    explanation: "An account marked `#[account(mut)]` in the program was passed as read-only.",
    suggestion: "Set `isWritable: true` for this account in your transaction instruction."
  },
  2001: {
    title: "Anchor 2001: ConstraintHasOne",
    explanation: "A `has_one` relationship check failed between the state account and a linked account.",
    suggestion: "Pass the exact authority/mint/config pubkey stored inside the parent account."
  },
  2002: {
    title: "Anchor 2002: ConstraintSigner",
    explanation: "An account required to be a signer did not sign the transaction.",
    suggestion: "Include the account's keypair in transaction signers."
  },
  2003: {
    title: "Anchor 2003: ConstraintRaw",
    explanation: "A custom `#[account(constraint = ...)]` assertion evaluated to false.",
    suggestion: "Inspect the Anchor log line right above this error to see which account failed validation."
  },
  2004: {
    title: "Anchor 2004: ConstraintOwner",
    explanation: "The account is not owned by the expected program.",
    suggestion: "Double-check the account address and program ID."
  },
  2006: {
    title: "Anchor 2006: ConstraintSeeds",
    explanation: "The passed PDA address does not match the program's `seeds = [...]` derivation.",
    suggestion: "Recalculate the PDA with the exact seed order, pubkeys, and integer endianness (little-endian)."
  },
  3003: {
    title: "Anchor 3003: AccountDiscriminatorMismatch",
    explanation: "The 8-byte account discriminator doesn't match the Rust struct expected by the instruction.",
    suggestion: "You likely passed the wrong account type in that slot — check account order in the IDL."
  },
  3007: {
    title: "Anchor 3007: AccountNotInitialized",
    explanation: "Anchor expected an already-initialized account, but the account is empty (0 bytes / owned by System Program).",
    suggestion: "Initialize the account first in a prior instruction or use `init_if_needed`."
  },
  3012: {
    title: "Anchor 3012: AccountNotSigner",
    explanation: "The account was expected to sign the transaction but did not.",
    suggestion: "Add the account as a signer when signing the transaction."
  }
};
function decodeSolanaError(rawError, logs = [], instructionPrograms = []) {
  if (!rawError)
    return null;
  const anchorLogMatch = logs.map((line) => line.match(/AnchorError.*?Error Code:\s*(\w+)\.\s*Error Number:\s*(\d+)\.\s*Error Message:\s*(.+)$/i)).find(Boolean);
  if (typeof rawError === "string") {
    const known = TOP_LEVEL_ERRORS[rawError];
    if (known) {
      return {
        code: rawError,
        title: known.title,
        explanation: known.explanation,
        suggestion: known.suggestion,
        rawError
      };
    }
    return {
      code: rawError,
      title: `Transaction Error: ${rawError}`,
      explanation: `The Solana runtime rejected the transaction with error code "${rawError}".`,
      suggestion: "Inspect the execution logs and account balances to identify the root cause.",
      rawError
    };
  }
  if (typeof rawError === "object" && rawError !== null) {
    const obj = rawError;
    if ("InstructionError" in obj && Array.isArray(obj.InstructionError)) {
      const [ixIndex, ixErr] = obj.InstructionError;
      const programId = instructionPrograms[ixIndex];
      const programInfo = programId ? getProgramInfo(programId) : undefined;
      if (typeof ixErr === "string") {
        const knownIx = INSTRUCTION_ERROR_STRINGS[ixErr];
        return {
          code: `InstructionError[${ixIndex}]:${ixErr}`,
          title: knownIx ? knownIx.title : `Instruction #${ixIndex + 1} Error: ${ixErr}`,
          explanation: knownIx ? knownIx.explanation : `Instruction #${ixIndex + 1} failed with runtime error "${ixErr}".`,
          suggestion: knownIx ? knownIx.suggestion : "Review the instruction logs and verify account permissions/data.",
          instructionIndex: ixIndex,
          programId,
          programName: programInfo?.name,
          rawError
        };
      }
      if (typeof ixErr === "object" && ixErr !== null && "Custom" in ixErr) {
        const customCode = Number(ixErr.Custom);
        const hexCode = `0x${customCode.toString(16)}`;
        if (anchorLogMatch) {
          const [, errName, errNum, errMsg] = anchorLogMatch;
          const anchorHint = ANCHOR_ERRORS[Number(errNum)];
          return {
            code: `Anchor:${errName} (${errNum} / ${hexCode})`,
            title: `Anchor Error: ${errName} (${errNum})`,
            explanation: errMsg?.trim() || anchorHint?.explanation || "Anchor program returned a custom error.",
            suggestion: anchorHint?.suggestion || "Inspect the Anchor program source/IDL for this error code and verify input accounts and constraints.",
            instructionIndex: ixIndex,
            programId,
            programName: programInfo?.name,
            rawError
          };
        }
        if (programId === "11111111111111111111111111111111" && SYSTEM_CUSTOM_ERRORS[customCode]) {
          const entry = SYSTEM_CUSTOM_ERRORS[customCode];
          return {
            code: `System:${hexCode} (${customCode})`,
            ...entry,
            instructionIndex: ixIndex,
            programId,
            programName: programInfo?.name,
            rawError
          };
        }
        if ((programId === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" || programId === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb") && SPL_TOKEN_ERRORS[customCode]) {
          const entry = SPL_TOKEN_ERRORS[customCode];
          return {
            code: `SPLToken:${hexCode} (${customCode})`,
            ...entry,
            instructionIndex: ixIndex,
            programId,
            programName: programInfo?.name,
            rawError
          };
        }
        if (ANCHOR_ERRORS[customCode]) {
          const entry = ANCHOR_ERRORS[customCode];
          return {
            code: `Anchor:${customCode} (${hexCode})`,
            ...entry,
            instructionIndex: ixIndex,
            programId,
            programName: programInfo?.name,
            rawError
          };
        }
        const isUserAnchorRange = customCode >= 6000;
        return {
          code: `Custom:${customCode} (${hexCode})`,
          title: isUserAnchorRange ? `Custom Anchor Program Error #${customCode} (${hexCode})` : `Program Custom Error #${customCode} (${hexCode})`,
          explanation: isUserAnchorRange ? `Program ${programInfo?.name ?? "Unknown"} returned a custom Anchor error (offset ${customCode - 6000} in its #[error_code] enum).` : `Program ${programInfo?.name ?? "Unknown"} exited with custom error code ${customCode} (${hexCode}).`,
          suggestion: "Check the execution log lines immediately preceding this failure or look up error code " + `${customCode} (${hexCode}) in the program's IDL.`,
          instructionIndex: ixIndex,
          programId,
          programName: programInfo?.name,
          rawError
        };
      }
    }
    const firstKey = Object.keys(obj)[0] ?? "UnknownError";
    const known = TOP_LEVEL_ERRORS[firstKey];
    return {
      code: firstKey,
      title: known ? known.title : `Transaction Error: ${firstKey}`,
      explanation: known ? known.explanation : `The Solana runtime returned error "${firstKey}": ${JSON.stringify(obj[firstKey])}.`,
      suggestion: known ? known.suggestion : "Check the raw RPC error and execution logs below.",
      rawError
    };
  }
  return {
    code: "UnknownError",
    title: "Transaction Failed",
    explanation: `Unexpected error payload: ${String(rawError)}`,
    suggestion: "Inspect the raw execution logs for details.",
    rawError
  };
}

// src/solana/logs.ts
var INVOKE_RE = /^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) invoke \[(\d+)\]$/;
var SUCCESS_RE = /^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) success$/;
var FAILED_RE = /^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) failed: (.+)$/;
var CONSUMED_RE = /^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) consumed (\d+) of (\d+) compute units$/;
function parseExecutionLogs(rawLogs) {
  const logs = rawLogs ?? [];
  const roots = [];
  const stack = [];
  let nextId = 1;
  let maxDepth = 0;
  for (const line of logs) {
    const invokeMatch = line.match(INVOKE_RE);
    if (invokeMatch) {
      const programId = invokeMatch[1];
      const depth = Number(invokeMatch[2]);
      if (depth > maxDepth)
        maxDepth = depth;
      const info = getProgramInfo(programId);
      const node = {
        id: `inv-${nextId++}`,
        programId,
        programName: info.name,
        category: info.category,
        depth,
        status: "unknown",
        computeUnitsConsumed: null,
        computeUnitsAllocated: null,
        errorMessage: null,
        logs: [],
        children: []
      };
      const parent = stack[stack.length - 1];
      if (parent && depth > parent.depth) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
      stack.push(node);
      continue;
    }
    const consumedMatch = line.match(CONSUMED_RE);
    if (consumedMatch) {
      const consumed = Number(consumedMatch[2]);
      const allocated = Number(consumedMatch[3]);
      const current = stack[stack.length - 1];
      if (current) {
        current.computeUnitsConsumed = consumed;
        current.computeUnitsAllocated = allocated;
      }
      continue;
    }
    const successMatch = line.match(SUCCESS_RE);
    if (successMatch) {
      const current = stack.pop();
      if (current) {
        current.status = "success";
      }
      continue;
    }
    const failedMatch = line.match(FAILED_RE);
    if (failedMatch) {
      const errMsg = failedMatch[2];
      const current = stack.pop();
      if (current) {
        current.status = "failed";
        current.errorMessage = errMsg;
      }
      continue;
    }
    const current = stack[stack.length - 1];
    if (current) {
      current.logs.push(line);
    }
  }
  const totalComputeUnitsFromLogs = roots.reduce((sum, node) => sum + (node.computeUnitsConsumed ?? 0), 0);
  const byProgram = new Map;
  function collectCounts(nodes, isTopLevel) {
    for (const node of nodes) {
      const existing = byProgram.get(node.programId);
      const addedCu = isTopLevel ? node.computeUnitsConsumed ?? 0 : 0;
      if (existing) {
        existing.invocations += 1;
        existing.totalComputeUnits += addedCu;
      } else {
        byProgram.set(node.programId, {
          programId: node.programId,
          programName: node.programName,
          category: node.category,
          invocations: 1,
          totalComputeUnits: addedCu
        });
      }
      collectCounts(node.children, false);
    }
  }
  collectCounts(roots, true);
  const programCompute = Array.from(byProgram.values()).map((entry) => ({
    ...entry,
    sharePercent: totalComputeUnitsFromLogs > 0 ? Math.round(entry.totalComputeUnits / totalComputeUnitsFromLogs * 1000) / 10 : 0
  })).sort((a, b) => b.totalComputeUnits - a.totalComputeUnits || b.invocations - a.invocations);
  return {
    invocations: roots,
    programCompute,
    totalComputeUnitsFromLogs,
    maxDepth,
    rawLogCount: logs.length
  };
}

// src/solana/wire.ts
var BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
var BASE58_MAP = new Map(BASE58_ALPHABET.split("").map((ch, idx) => [ch, idx]));
function base58Encode(bytes) {
  if (bytes.length === 0)
    return "";
  const digits = [0];
  for (let i = 0;i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0;j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let leadingZeros = 0;
  for (let i = 0;i < bytes.length && bytes[i] === 0; i++) {
    leadingZeros++;
  }
  let result = "1".repeat(leadingZeros);
  if (leadingZeros < bytes.length) {
    for (let i = digits.length - 1;i >= 0; i--) {
      result += BASE58_ALPHABET[digits[i]];
    }
  }
  return result;
}
function base58Decode(str) {
  if (!str)
    return new Uint8Array(0);
  const bytes = [0];
  for (let i = 0;i < str.length; i++) {
    const val = BASE58_MAP.get(str[i]);
    if (val === undefined) {
      throw new Error(`Invalid base58 character: ${str[i]}`);
    }
    let carry = val;
    for (let j = 0;j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 255;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 255);
      carry >>= 8;
    }
  }
  let leadingZeros = 0;
  for (let i = 0;i < str.length && str[i] === "1"; i++) {
    leadingZeros++;
  }
  const payload = leadingZeros === str.length ? [] : bytes;
  const out = new Uint8Array(leadingZeros + payload.length);
  for (let i = 0;i < payload.length; i++) {
    out[leadingZeros + i] = payload[payload.length - 1 - i];
  }
  return out;
}
function randomPubkeyBase58() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base58Encode(bytes);
}
function encodeCompactU16(value) {
  const out = [];
  let rem = value;
  while (true) {
    let elem = rem & 127;
    rem >>= 7;
    if (rem === 0) {
      out.push(elem);
      break;
    }
    elem |= 128;
    out.push(elem);
  }
  return out;
}
function decodeCompactU16(bytes, offset) {
  let value = 0;
  let shift = 0;
  let pos = offset;
  while (pos < bytes.length) {
    const byte = bytes[pos++];
    value |= (byte & 127) << shift;
    if ((byte & 128) === 0) {
      return { value, nextOffset: pos };
    }
    shift += 7;
  }
  throw new Error("Truncated compact-u16 in Solana transaction.");
}
function decodeWireTransaction(base64Tx) {
  const cleaned = base64Tx.trim().replace(/\s+/g, "");
  if (!cleaned) {
    throw new Error("Base64 transaction payload is empty.");
  }
  const bytes = Uint8Array.from(Buffer.from(cleaned, "base64"));
  if (bytes.length < 32) {
    throw new Error("Decoded transaction is too short to be a valid Solana transaction.");
  }
  let pos = 0;
  const sigCount = decodeCompactU16(bytes, pos);
  pos = sigCount.nextOffset + sigCount.value * 64;
  if (pos >= bytes.length) {
    throw new Error("Invalid Solana transaction: truncated signature array.");
  }
  let version = "legacy";
  const prefix = bytes[pos];
  if ((prefix & 128) !== 0) {
    version = String(prefix & 127);
    pos += 1;
  }
  pos += 3;
  if (pos >= bytes.length) {
    throw new Error("Invalid Solana transaction: truncated message header.");
  }
  const keyCount = decodeCompactU16(bytes, pos);
  pos = keyCount.nextOffset;
  const accountKeys = [];
  for (let i = 0;i < keyCount.value; i++) {
    if (pos + 32 > bytes.length) {
      throw new Error("Invalid Solana transaction: truncated account keys.");
    }
    accountKeys.push(base58Encode(bytes.subarray(pos, pos + 32)));
    pos += 32;
  }
  pos += 32;
  if (pos > bytes.length) {
    throw new Error("Invalid Solana transaction: truncated blockhash.");
  }
  const ixCount = decodeCompactU16(bytes, pos);
  pos = ixCount.nextOffset;
  const instructions = [];
  for (let i = 0;i < ixCount.value; i++) {
    if (pos >= bytes.length)
      break;
    const programIdIndex = bytes[pos++];
    const accCount = decodeCompactU16(bytes, pos);
    pos = accCount.nextOffset + accCount.value;
    const dataLen = decodeCompactU16(bytes, pos);
    const dataStart = dataLen.nextOffset;
    const dataEnd = Math.min(bytes.length, dataStart + dataLen.value);
    const dataHex = Buffer.from(bytes.subarray(dataStart, dataEnd)).toString("hex");
    pos = dataEnd;
    const programId = accountKeys[programIdIndex] ?? `UnknownIndex(${programIdIndex})`;
    instructions.push({
      programId,
      accountCount: accCount.value,
      dataHex
    });
  }
  return { version, accountKeys, instructions };
}
function buildUnsignedV0Base64(payerPubkey, recentBlockhash, instructions) {
  const metaMap = new Map;
  metaMap.set(payerPubkey, { pubkey: payerPubkey, isSigner: true, isWritable: true });
  for (const ix of instructions) {
    for (const acc of ix.accounts) {
      const prev = metaMap.get(acc.pubkey);
      if (prev) {
        prev.isSigner = prev.isSigner || acc.isSigner;
        prev.isWritable = prev.isWritable || acc.isWritable;
      } else {
        metaMap.set(acc.pubkey, { ...acc });
      }
    }
    if (!metaMap.has(ix.programId)) {
      metaMap.set(ix.programId, { pubkey: ix.programId, isSigner: false, isWritable: false });
    }
  }
  const all = Array.from(metaMap.values());
  const payer = all.find((a) => a.pubkey === payerPubkey);
  const rest = all.filter((a) => a.pubkey !== payerPubkey);
  const writableSigners = rest.filter((a) => a.isSigner && a.isWritable);
  const readonlySigners = rest.filter((a) => a.isSigner && !a.isWritable);
  const writableNonSigners = rest.filter((a) => !a.isSigner && a.isWritable);
  const readonlyNonSigners = rest.filter((a) => !a.isSigner && !a.isWritable);
  const ordered = [
    payer,
    ...writableSigners,
    ...readonlySigners,
    ...writableNonSigners,
    ...readonlyNonSigners
  ];
  const indexByKey = new Map(ordered.map((a, i) => [a.pubkey, i]));
  const numRequiredSignatures = 1 + writableSigners.length + readonlySigners.length;
  const numReadonlySigned = readonlySigners.length;
  const numReadonlyUnsigned = readonlyNonSigners.length;
  const out = [];
  out.push(...encodeCompactU16(numRequiredSignatures));
  for (let i = 0;i < numRequiredSignatures * 64; i++) {
    out.push(0);
  }
  out.push(128);
  out.push(numRequiredSignatures, numReadonlySigned, numReadonlyUnsigned);
  out.push(...encodeCompactU16(ordered.length));
  for (const acc of ordered) {
    const keyBytes = base58Decode(acc.pubkey);
    if (keyBytes.length !== 32) {
      throw new Error(`Expected 32-byte public key, got ${keyBytes.length} for ${acc.pubkey}`);
    }
    out.push(...keyBytes);
  }
  const bhBytes = base58Decode(recentBlockhash);
  if (bhBytes.length !== 32) {
    throw new Error("Invalid recentBlockhash length.");
  }
  out.push(...bhBytes);
  out.push(...encodeCompactU16(instructions.length));
  for (const ix of instructions) {
    out.push(indexByKey.get(ix.programId));
    out.push(...encodeCompactU16(ix.accounts.length));
    for (const acc of ix.accounts) {
      out.push(indexByKey.get(acc.pubkey));
    }
    out.push(...encodeCompactU16(ix.data.length));
    out.push(...ix.data);
  }
  out.push(0);
  return Buffer.from(out).toString("base64");
}
function encodeSetComputeUnitLimit(units) {
  const buf = new Uint8Array(5);
  buf[0] = 2;
  new DataView(buf.buffer).setUint32(1, units, true);
  return buf;
}
function encodeSetComputeUnitPrice(microLamports) {
  const buf = new Uint8Array(9);
  buf[0] = 3;
  new DataView(buf.buffer).setBigUint64(1, microLamports, true);
  return buf;
}
function encodeSystemTransfer(lamports) {
  const buf = new Uint8Array(12);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 2, true);
  view.setBigUint64(4, lamports, true);
  return buf;
}

// src/solana/analyzer.ts
var LAMPORTS_PER_SOL = 1e9;
var SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
var COMPUTE_BUDGET_PROGRAM_ID = "ComputeBudget111111111111111111111111111111";
var MEMO_V2_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
async function rpcCall(rpcUrl, method, params) {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params
    })
  });
  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status} (${res.statusText})`);
  }
  const json = await res.json();
  if (json.error) {
    throw new Error(`Solana RPC error ${json.error.code}: ${json.error.message}`);
  }
  return json.result;
}
function lamportsToSol(lamports) {
  return Math.round(lamports / LAMPORTS_PER_SOL * 1e9) / 1e9;
}
async function inspectTransaction(signature, cluster, customRpcUrl) {
  const trimmed = signature.trim();
  if (!trimmed || trimmed.length < 32 || trimmed.length > 100) {
    throw new Error("Please provide a valid Solana transaction signature.");
  }
  const rpcUrl = resolveRpcUrl(cluster, customRpcUrl);
  const tx = await rpcCall(rpcUrl, "getTransaction", [
    trimmed,
    {
      encoding: "jsonParsed",
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed"
    }
  ]);
  if (!tx || !tx.meta) {
    throw new Error(`Transaction not found on ${cluster}. Verify the signature and selected cluster (Devnet vs. Mainnet-Beta).`);
  }
  const accountKeys = tx.transaction.message.accountKeys;
  const instructions = tx.transaction.message.instructions.map((ix, index) => {
    const programId = ix.programId;
    const info = getProgramInfo(programId);
    if (ix.parsed && typeof ix.parsed === "object") {
      return {
        index,
        programId,
        programName: info.name,
        category: info.category,
        parsedType: ix.parsed.type ?? null,
        parsedInfo: ix.parsed.info ?? null,
        accountCount: 0
      };
    }
    return {
      index,
      programId,
      programName: info.name,
      category: info.category,
      parsedType: null,
      parsedInfo: null,
      accountCount: Array.isArray(ix.accounts) ? ix.accounts.length : 0
    };
  });
  const solDiffs = [];
  const preBalances = tx.meta.preBalances;
  const postBalances = tx.meta.postBalances;
  for (let i = 0;i < accountKeys.length; i++) {
    const key = accountKeys[i];
    const beforeLamports = preBalances[i] ?? 0;
    const afterLamports = postBalances[i] ?? 0;
    const deltaLamports = afterLamports - beforeLamports;
    if (!key)
      continue;
    if (deltaLamports !== 0 || i === 0) {
      solDiffs.push({
        address: key.pubkey,
        beforeLamports,
        afterLamports,
        deltaLamports,
        deltaSol: lamportsToSol(deltaLamports),
        isSigner: key.signer,
        isWritable: key.writable
      });
    }
  }
  const preTokenMap = new Map;
  for (const tb of tx.meta.preTokenBalances ?? []) {
    const key = `${tb.accountIndex}:${tb.mint}`;
    preTokenMap.set(key, {
      owner: tb.owner ?? "Unknown",
      mint: tb.mint,
      decimals: tb.uiTokenAmount.decimals,
      amount: tb.uiTokenAmount.uiAmount ?? 0,
      uiString: tb.uiTokenAmount.uiAmountString ?? "0"
    });
  }
  const tokenDiffs = [];
  const seenTokenKeys = new Set;
  for (const tb of tx.meta.postTokenBalances ?? []) {
    const key = `${tb.accountIndex}:${tb.mint}`;
    seenTokenKeys.add(key);
    const pre = preTokenMap.get(key);
    const beforeAmt = pre?.amount ?? 0;
    const afterAmt = tb.uiTokenAmount.uiAmount ?? 0;
    const delta = Math.round((afterAmt - beforeAmt) * 1e9) / 1e9;
    if (delta !== 0) {
      tokenDiffs.push({
        owner: tb.owner ?? pre?.owner ?? "Unknown",
        mint: tb.mint,
        decimals: tb.uiTokenAmount.decimals,
        beforeAmount: pre?.uiString ?? "0",
        afterAmount: tb.uiTokenAmount.uiAmountString ?? "0",
        deltaAmount: delta
      });
    }
  }
  for (const [key, pre] of preTokenMap.entries()) {
    if (!seenTokenKeys.has(key) && pre.amount !== 0) {
      tokenDiffs.push({
        owner: pre.owner,
        mint: pre.mint,
        decimals: pre.decimals,
        beforeAmount: pre.uiString,
        afterAmount: "0",
        deltaAmount: -pre.amount
      });
    }
  }
  const rawLogs = tx.meta.logMessages ?? [];
  const trace = parseExecutionLogs(rawLogs);
  const instructionPrograms = instructions.map((ix) => ix.programId);
  const errorDiagnosis = decodeSolanaError(tx.meta.err, rawLogs, instructionPrograms);
  const status = tx.meta.err ? "failed" : "success";
  const version = tx.version === undefined ? "legacy" : String(tx.version);
  const computeUnitsConsumed = tx.meta.computeUnitsConsumed ?? trace.totalComputeUnitsFromLogs;
  const optimizations = analyzeComputeOptimization({
    computeUnitsConsumed,
    version,
    instructions,
    trace,
    status
  });
  return {
    mode: "inspect",
    signature: trimmed,
    cluster,
    explorerUrl: getExplorerTxUrl(trimmed, cluster),
    slot: tx.slot,
    blockTime: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
    version,
    status,
    feeLamports: tx.meta.fee,
    feeSol: lamportsToSol(tx.meta.fee),
    computeUnitsConsumed,
    instructions,
    solDiffs,
    tokenDiffs,
    trace,
    errorDiagnosis,
    optimizations,
    rawLogs
  };
}
async function simulateBase64Transaction(base64Tx, cluster, customRpcUrl, replaceRecentBlockhash = true) {
  const cleaned = base64Tx.trim().replace(/\s+/g, "");
  const decoded = decodeWireTransaction(cleaned);
  const instructions = decoded.instructions.map((ix, index) => {
    const info = getProgramInfo(ix.programId);
    return {
      index,
      programId: ix.programId,
      programName: info.name,
      category: info.category,
      parsedType: null,
      parsedInfo: null,
      accountCount: ix.accountCount
    };
  });
  const rpcUrl = resolveRpcUrl(cluster, customRpcUrl);
  const sim = await rpcCall(rpcUrl, "simulateTransaction", [
    cleaned,
    {
      encoding: "base64",
      sigVerify: false,
      replaceRecentBlockhash,
      commitment: "confirmed"
    }
  ]);
  const rawLogs = sim.value.logs ?? [];
  const trace = parseExecutionLogs(rawLogs);
  const instructionPrograms = instructions.map((ix) => ix.programId);
  const errorDiagnosis = decodeSolanaError(sim.value.err, rawLogs, instructionPrograms);
  const returnData = sim.value.returnData ? {
    programId: sim.value.returnData.programId,
    dataBase64: sim.value.returnData.data[0] ?? ""
  } : null;
  const status = sim.value.err ? "failed" : "success";
  const computeUnitsConsumed = sim.value.unitsConsumed ?? trace.totalComputeUnitsFromLogs;
  const optimizations = analyzeComputeOptimization({
    computeUnitsConsumed,
    version: decoded.version,
    instructions,
    trace,
    status
  });
  return {
    mode: "simulate",
    cluster,
    version: decoded.version,
    status,
    computeUnitsConsumed,
    instructions,
    trace,
    errorDiagnosis,
    optimizations,
    rawLogs,
    returnData
  };
}
var cachedDevnetFundedPubkey = null;
async function findActiveFundedAccount(rpcUrl) {
  if (cachedDevnetFundedPubkey && Date.now() - cachedDevnetFundedPubkey.fetchedAt < 10 * 60 * 1000) {
    return cachedDevnetFundedPubkey.pubkey;
  }
  try {
    const sigs = await rpcCall(rpcUrl, "getSignaturesForAddress", [MEMO_V2_PROGRAM_ID, { limit: 1, commitment: "confirmed" }]);
    const firstSig = sigs[0]?.signature;
    if (firstSig) {
      const tx = await rpcCall(rpcUrl, "getTransaction", [
        firstSig,
        { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }
      ]);
      const payer = tx?.transaction.message.accountKeys[0]?.pubkey;
      if (payer) {
        cachedDevnetFundedPubkey = { pubkey: payer, fetchedAt: Date.now() };
        return payer;
      }
    }
  } catch {}
  return randomPubkeyBase58();
}
async function runDevnetSandbox(scenario) {
  const cluster = "devnet";
  const rpcUrl = resolveRpcUrl(cluster);
  const bhRes = await rpcCall(rpcUrl, "getLatestBlockhash", [
    { commitment: "confirmed" }
  ]);
  const blockhash = bhRes.value.blockhash;
  let payer;
  let instructions;
  let scenarioLabel;
  if (scenario === "memo_and_compute_budget") {
    payer = await findActiveFundedAccount(rpcUrl);
    scenarioLabel = "ComputeBudget + SPL Memo v2 (Live Devnet Pre-Flight)";
    instructions = [
      {
        programId: COMPUTE_BUDGET_PROGRAM_ID,
        accounts: [],
        data: encodeSetComputeUnitLimit(40000)
      },
      {
        programId: COMPUTE_BUDGET_PROGRAM_ID,
        accounts: [],
        data: encodeSetComputeUnitPrice(5000n)
      },
      {
        programId: MEMO_V2_PROGRAM_ID,
        accounts: [{ pubkey: payer, isSigner: true, isWritable: false }],
        data: new TextEncoder().encode("SolTrace Pre-Flight Devnet Verification")
      }
    ];
  } else if (scenario === "insufficient_sol_error") {
    payer = await findActiveFundedAccount(rpcUrl);
    const recipient = randomPubkeyBase58();
    scenarioLabel = "System Program Transfer Overflow (Error Diagnosis Demo)";
    instructions = [
      {
        programId: COMPUTE_BUDGET_PROGRAM_ID,
        accounts: [],
        data: encodeSetComputeUnitLimit(20000)
      },
      {
        programId: SYSTEM_PROGRAM_ID,
        accounts: [
          { pubkey: payer, isSigner: true, isWritable: true },
          { pubkey: recipient, isSigner: false, isWritable: true }
        ],
        data: encodeSystemTransfer(999999999n * BigInt(LAMPORTS_PER_SOL))
      }
    ];
  } else {
    payer = randomPubkeyBase58();
    scenarioLabel = "Unfunded Fee Payer (AccountNotFound Diagnosis Demo)";
    instructions = [
      {
        programId: MEMO_V2_PROGRAM_ID,
        accounts: [{ pubkey: payer, isSigner: true, isWritable: false }],
        data: new TextEncoder().encode("Hello from an unfunded keypair")
      }
    ];
  }
  const base64Transaction = buildUnsignedV0Base64(payer, blockhash, instructions);
  const result = await simulateBase64Transaction(base64Transaction, cluster, undefined, true);
  return {
    ...result,
    base64Transaction,
    scenarioLabel
  };
}
async function fetchLiveSamples(cluster, customRpcUrl) {
  const rpcUrl = resolveRpcUrl(cluster, customRpcUrl);
  const sigs = await rpcCall(rpcUrl, "getSignaturesForAddress", [MEMO_V2_PROGRAM_ID, { limit: 5, commitment: "confirmed" }]);
  return sigs.map((item) => ({
    signature: item.signature,
    slot: item.slot,
    explorerUrl: getExplorerTxUrl(item.signature, cluster)
  }));
}

// src/solana/idl.ts
import { createHash } from "node:crypto";
function toSnakeCase(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[-\s]+/g, "_").toLowerCase();
}
function computeAnchorDiscriminatorHex(instructionName) {
  const snake = toSnakeCase(instructionName);
  const hash = createHash("sha256").update(`global:${snake}`).digest();
  return Buffer.from(hash.subarray(0, 8)).toString("hex");
}
function parseAnchorIdl(raw) {
  let obj;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      throw new Error("Invalid Anchor IDL JSON: could not parse JSON.");
    }
  } else if (raw && typeof raw === "object") {
    obj = raw;
  } else {
    throw new Error("Anchor IDL must be a JSON object or JSON string.");
  }
  const programName = obj.metadata?.name || obj.name || "Anchor Program";
  const instructionByDiscHex = new Map;
  for (const ix of obj.instructions ?? []) {
    if (!ix || typeof ix.name !== "string")
      continue;
    const discHex = Array.isArray(ix.discriminator) && ix.discriminator.length === 8 ? Buffer.from(ix.discriminator).toString("hex") : computeAnchorDiscriminatorHex(ix.name);
    instructionByDiscHex.set(discHex, {
      name: ix.name,
      accounts: (ix.accounts ?? []).map((a) => a.name).filter(Boolean)
    });
  }
  const errorByCode = new Map;
  for (const err of obj.errors ?? []) {
    if (!err || typeof err.code !== "number" || typeof err.name !== "string")
      continue;
    errorByCode.set(err.code, {
      name: err.name,
      msg: err.msg || `Custom Anchor error ${err.name} (${err.code}).`
    });
  }
  return {
    programName,
    programAddress: typeof obj.address === "string" ? obj.address : undefined,
    instructionByDiscHex,
    errorByCode,
    instructionCount: instructionByDiscHex.size,
    errorCount: errorByCode.size
  };
}
function matchIdlAgainstData(idl, instructionDataHexList, customErrorCode) {
  const matchedInstructions = [];
  for (const item of instructionDataHexList) {
    if (item.dataHex.length < 16)
      continue;
    const discHex = item.dataHex.slice(0, 16).toLowerCase();
    const match = idl.instructionByDiscHex.get(discHex);
    if (match) {
      matchedInstructions.push({
        instructionIndex: item.index,
        anchorName: match.name,
        discriminatorHex: discHex,
        expectedAccounts: match.accounts
      });
    }
  }
  let matchedError = null;
  if (typeof customErrorCode === "number") {
    const err = idl.errorByCode.get(customErrorCode);
    if (err) {
      matchedError = {
        code: customErrorCode,
        name: err.name,
        msg: err.msg
      };
    }
  }
  return {
    programName: idl.programName,
    programAddress: idl.programAddress,
    instructionCount: idl.instructionCount,
    errorCount: idl.errorCount,
    matchedInstructions,
    matchedError
  };
}
var SAMPLE_ANCHOR_IDL = {
  address: "Escrow1111111111111111111111111111111111111",
  metadata: { name: "soltrace_escrow_demo", version: "0.1.0" },
  instructions: [
    {
      name: "initialize_escrow",
      accounts: [{ name: "maker" }, { name: "escrow_pda" }, { name: "mint_a" }, { name: "system_program" }]
    },
    {
      name: "release_funds",
      accounts: [{ name: "maker" }, { name: "taker" }, { name: "escrow_pda" }, { name: "token_program" }]
    }
  ],
  errors: [
    { code: 6000, name: "EscrowAlreadyFunded", msg: "This escrow vault has already been funded." },
    { code: 6001, name: "DeadlineExpired", msg: "The escrow release deadline has already passed." },
    { code: 6002, name: "UnauthorizedSigner", msg: "Only the designated maker or arbiter can release funds." }
  ]
};

// src/solana/guard.ts
var SYSTEM = "11111111111111111111111111111111";
var TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
var TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
var MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
var BUDGET = "ComputeBudget111111111111111111111111111111";
var MAX_TX_BYTES = 1232;
function parseTransaction(input) {
  const clean = input.trim().replace(/\s/g, "");
  if (!clean || clean.length > Math.ceil(MAX_TX_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean))
    throw new Error("Invalid or oversized base64 transaction.");
  const bytes = Buffer.from(clean, "base64");
  if (bytes.length > MAX_TX_BYTES || bytes.toString("base64").replace(/=+$/, "") !== clean.replace(/=+$/, ""))
    throw new Error("Invalid base64 encoding.");
  let pos = 0;
  function take(n) {
    if (!Number.isInteger(n) || n < 0 || pos + n > bytes.length)
      throw new Error("Truncated transaction.");
    const part = bytes.subarray(pos, pos + n);
    pos += n;
    return part;
  }
  const byte = () => take(1)[0];
  function compact() {
    let value = 0;
    for (let i = 0;i < 3; i++) {
      const b = byte();
      if (i === 2 && b > 3)
        throw new Error("Invalid compact-u16.");
      value |= (b & 127) << 7 * i;
      if (!(b & 128)) {
        if (i && b === 0)
          throw new Error("Noncanonical compact-u16.");
        return value;
      }
    }
    throw new Error("Invalid compact-u16.");
  }
  const signatures = compact();
  const sigBytes = take(signatures * 64);
  if (pos >= bytes.length)
    throw new Error("Missing transaction message.");
  const version = bytes[pos] & 128 ? byte() & 127 : "legacy";
  if (version !== "legacy" && version !== 0)
    throw new Error("Unsupported transaction version; only legacy and v0 are checked.");
  const required = byte(), readonlySigned = byte(), readonlyUnsigned = byte();
  const count = compact();
  if (!required || signatures !== required || required > count || readonlySigned >= required || readonlyUnsigned > count - required || count > 256)
    throw new Error("Invalid message header or signature count.");
  const keys = Array.from({ length: count }, () => base58Encode(take(32)));
  if (new Set(keys).size !== count)
    throw new Error("Duplicate static account keys.");
  take(32);
  const ixCount = compact();
  const instructions = [];
  for (let i = 0;i < ixCount; i++) {
    const program = byte();
    if (program >= count || program === 0)
      throw new Error("Invalid program account index.");
    const accounts = Array.from(take(compact()));
    const data = take(compact());
    instructions.push({ program: keys[program], accounts, data });
  }
  let lookups = 0, loaded = 0;
  if (version === 0) {
    lookups = compact();
    for (let i = 0;i < lookups; i++) {
      take(32);
      const writable = compact();
      take(writable);
      const readonly = compact();
      take(readonly);
      if (!writable && !readonly)
        throw new Error("Empty lookup table entry.");
      loaded += writable + readonly;
    }
  }
  if (pos !== bytes.length || count + loaded > 256 || instructions.some((ix) => ix.accounts.some((a) => a >= count + loaded)))
    throw new Error("Invalid trailing bytes or account index.");
  return { version, keys, required, signaturesPresent: Array.from({ length: required }, (_, i) => sigBytes.subarray(i * 64, (i + 1) * 64).some((b) => b !== 0)).filter(Boolean).length, lookups, instructions };
}
function guardTransaction(transaction, maxTransferSol = "0.1") {
  if (!/^\d{1,10}(?:\.\d{1,9})?$/.test(maxTransferSol))
    throw new Error("SOL transfer limit must be a nonnegative decimal with at most 9 decimal places.");
  const [whole, fraction = ""] = maxTransferSol.split(".");
  const limit = BigInt(whole) * 1000000000n + BigInt(fraction.padEnd(9, "0"));
  const tx = parseTransaction(transaction);
  const findings = [];
  const add = (severity, code, instruction, message) => findings.push({ severity, code, instruction, message });
  let total = 0n;
  if (tx.lookups)
    add("review", "UNRESOLVED_LOOKUPS", null, "Address lookup tables are not resolved offline. Review every loaded account using a trusted RPC before signing.");
  const instructions = tx.instructions.map((ix, index) => {
    const name = getProgramInfo(ix.program).name;
    const data = ix.data;
    let action = "Unreviewed instruction";
    if (ix.program === SYSTEM && data.length === 12 && data.readUInt32LE(0) === 2 && ix.accounts.length >= 2) {
      const amount = data.readBigUInt64LE(4);
      total += amount;
      action = "System SOL transfer";
      add("review", "SOL_TRANSFER", index, `Transfers ${amount} lamports to ${tx.keys[ix.accounts[1]] ?? "an unresolved lookup-table account"}. Verify the recipient.`);
    } else if (ix.program === TOKEN || ix.program === TOKEN_2022) {
      const sensitive = { 4: "Approve delegate", 6: "Set authority", 8: "Burn tokens", 9: "Close token account", 13: "Approve checked", 15: "Burn checked" };
      const op = data[0];
      if (op !== undefined && sensitive[op]) {
        action = sensitive[op];
        add("block", "TOKEN_SENSITIVE", index, `${action}: this default policy blocks sensitive token permission or destructive operations.`);
      } else {
        action = "Token operation";
        add("review", "TOKEN_REVIEW", index, "Token instruction requires manual verification of assets, amounts, accounts and extensions.");
      }
    } else if (ix.program === MEMO && ix.accounts.length === 0) {
      action = "Memo (no accounts)";
    } else if (ix.program === BUDGET && data.length === 5 && data[0] === 2) {
      action = `Compute unit limit: ${data.readUInt32LE(1)}`;
      add("review", "COMPUTE_LIMIT", index, "Compute unit limit can affect the priority fee; check it against the price.");
    } else if (ix.program === BUDGET && data.length === 9 && data[0] === 3) {
      action = `Compute price: ${data.readBigUInt64LE(1)} micro-lamports/CU`;
      add("review", "COMPUTE_PRICE", index, "A priority-fee price is set; check the estimated fee before signing.");
    } else {
      add("review", "UNREVIEWED_PROGRAM", index, `${name}: this operation is not decoded by the guard. It may have additional effects, including CPI.`);
    }
    return { index, programId: ix.program, programName: name, action, accounts: ix.accounts.map((a) => tx.keys[a] ?? `Lookup account #${a}`) };
  });
  if (total > limit)
    add("block", "TRANSFER_LIMIT", null, `Total explicit SOL transfers (${total} lamports) exceed the configured cap (${limit} lamports).`);
  if (!instructions.length)
    add("review", "EMPTY_MESSAGE", null, "No instructions were found; verify transaction intent and fees.");
  return {
    verdict: findings.some((f) => f.severity === "block") ? "BLOCK" : findings.length ? "REVIEW" : "NO_FLAGS",
    version: tx.version,
    feePayer: tx.keys[0],
    requiredSignatures: tx.required,
    signaturesPresent: tx.signaturesPresent,
    lookupTables: tx.lookups,
    totalExplicitTransferLamports: total.toString(),
    transferLimitLamports: limit.toString(),
    findings,
    instructions,
    limitations: "Static check only, not a safety guarantee. Signatures are not verified; fees, account state, mint details, CPI, lookup table contents and runtime effects are not fully assessed. Never sign solely on this result. No RPC, wallet connection or broadcasting is performed."
  };
}
function guardDemo(scenario) {
  const key = (n) => base58Encode(new Uint8Array(32).fill(n));
  const payer = key(1), recipient = key(2), blockhash = key(3);
  const signer = { pubkey: payer, isSigner: true, isWritable: true };
  const destination = { pubkey: recipient, isSigner: false, isWritable: true };
  const approval = Buffer.alloc(9);
  approval[0] = 4;
  approval.writeBigUInt64LE(1000000n, 1);
  const instructions = scenario === "memo" ? [{ programId: MEMO, accounts: [], data: Buffer.from("SolTrace offline demo") }] : scenario === "transfer" ? [{ programId: SYSTEM, accounts: [signer, destination], data: encodeSystemTransfer(1000000000n) }] : [{ programId: TOKEN, accounts: [destination, { pubkey: key(4), isSigner: false, isWritable: false }, signer], data: approval }];
  return buildUnsignedV0Base64(payer, blockhash, instructions);
}

// src/ui.ts
var INDEX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>SolTrace — Solana Pre-Flight Simulator &amp; CU Debugger</title>
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <div class="app-shell">
      <header class="topbar">
        <div class="brand">
          <div class="brand-mark">ST</div>
          <div>
            <h1>SolTrace</h1>
            <p class="subtitle">Pre-flight Solana Transaction Simulator, CU Profiler &amp; Error Debugger</p>
          </div>
        </div>
        <div class="cluster-controls">
          <label class="field-inline">
            <span>Cluster</span>
            <select id="clusterSelect">
              <option value="devnet" selected>Solana Devnet (Free)</option>
              <option value="testnet">Solana Testnet</option>
              <option value="mainnet-beta">Mainnet-Beta (Read-Only)</option>
            </select>
          </label>
          <input
            id="customRpcInput"
            type="url"
            placeholder="Optional custom https:// RPC URL"
            aria-label="Optional custom RPC URL"
          />
        </div>
      </header>

      <main class="main-content">
        <nav class="tabs" role="tablist">
          <button class="tab active" data-tab="sandbox" role="tab">
            Live Devnet Sandbox <span class="badge">$0 Free</span>
          </button>
          <button class="tab" data-tab="inspect" role="tab">Inspect Signature</button>
          <button class="tab" data-tab="simulate" role="tab">Pre-Flight Simulate (Base64)</button>
          <button class="tab" data-tab="idl" role="tab">
            Anchor IDL Decoder <span class="badge">v2</span>
          </button>
          <button class="tab" data-tab="guard" role="tab">Transaction Guard</button>
        </nav>

        <!-- TAB 1: SANDBOX -->
        <section id="panel-sandbox" class="panel active">
          <div class="panel-header">
            <div>
              <h2>Zero-Cost Live Solana Devnet Sandbox</h2>
              <p class="muted">
                Build a real VersionedTransaction (v0) and pre-flight simulate it against live Solana Devnet RPC — no wallet or SOL required.
              </p>
            </div>
          </div>

          <div class="sandbox-grid">
            <article class="scenario-card">
              <div class="scenario-tag tag-ok">Success Trace</div>
              <h3>ComputeBudget + SPL Memo v2</h3>
              <p class="muted">
                Sets a 40,000 CU limit + priority fee and executes a live Memo v2 instruction on Devnet. Great for inspecting CU profiling and logs.
              </p>
              <button class="btn btn-primary" data-scenario="memo_and_compute_budget">
                Run Live Devnet Simulation
              </button>
            </article>

            <article class="scenario-card">
              <div class="scenario-tag tag-err">Program Error</div>
              <h3>System Transfer Overflow (0x1)</h3>
              <p class="muted">
                Simulates a 999,999,999 SOL transfer to trigger a real System Program custom error and showcase plain-English diagnosis.
              </p>
              <button class="btn btn-secondary" data-scenario="insufficient_sol_error">
                Trigger &amp; Diagnose Error
              </button>
            </article>

            <article class="scenario-card">
              <div class="scenario-tag tag-warn">Runtime Error</div>
              <h3>Unfunded Fee Payer</h3>
              <p class="muted">
                Generates a brand-new 0 SOL keypair and simulates a Memo tx to trigger a live <code>AccountNotFound</code> runtime rejection.
              </p>
              <button class="btn btn-secondary" data-scenario="unfunded_fee_payer">
                Test Unfunded Payer
              </button>
            </article>
          </div>
        </section>

        <!-- TAB 2: INSPECT SIGNATURE -->
        <section id="panel-inspect" class="panel">
          <div class="panel-header">
            <div>
              <h2>Inspect On-Chain Transaction</h2>
              <p class="muted">
                Paste any confirmed Solana transaction signature to decode instructions, CPI call depth, CU usage, and SOL / SPL token balance diffs.
              </p>
            </div>
            <button id="loadSamplesBtn" class="btn btn-ghost">Fetch Live Signatures</button>
          </div>

          <form id="inspectForm" class="input-row">
            <input
              id="signatureInput"
              type="text"
              placeholder="Paste Solana transaction signature (e.g. 5xK9...)"
              required
            />
            <button type="submit" class="btn btn-primary">Inspect Transaction</button>
          </form>

          <div id="samplesBar" class="samples-bar hidden"></div>
        </section>

        <!-- TAB 3: PRE-FLIGHT SIMULATE -->
        <section id="panel-simulate" class="panel">
          <div class="panel-header">
            <div>
              <h2>Pre-Flight Base64 Transaction Simulator</h2>
              <p class="muted">
                Simulate unsigned or signed legacy / v0 base64 transactions via <code>simulateTransaction</code> before users sign or spend fees.
              </p>
            </div>
          </div>

          <form id="simulateForm" class="stack">
            <textarea
              id="base64Input"
              rows="4"
              placeholder="Paste base64-encoded Solana transaction bytes..."
              required
            ></textarea>
            <div class="form-footer">
              <label class="checkbox-label">
                <input id="replaceBlockhashCheck" type="checkbox" checked />
                <span>Replace recent blockhash automatically (allows simulating expired/unsigned txs)</span>
              </label>
              <button type="submit" class="btn btn-primary">Run Pre-Flight Simulation</button>
            </div>
          </form>
        </section>

        <!-- TAB 4: ANCHOR IDL DECODER -->
        <section id="panel-idl" class="panel">
          <div class="panel-header">
            <div>
              <h2>Anchor IDL Decoder (v0.29 &amp; v0.30+)</h2>
              <p class="muted">
                Paste any Anchor IDL JSON to compute 8-byte SHA-256 instruction discriminators, match raw Base64 transactions, and decode custom <code>6000+</code> error codes.
              </p>
            </div>
            <button id="loadSampleIdlBtn" class="btn btn-ghost">Load Sample Escrow IDL</button>
          </div>

          <form id="idlForm" class="stack">
            <textarea
              id="idlJsonInput"
              rows="6"
              placeholder='Paste Anchor IDL JSON here (e.g. { "metadata": { "name": "..." }, "instructions": [...], "errors": [...] })'
              required
            ></textarea>
            <div class="input-row">
              <input
                id="idlErrorCodeInput"
                type="text"
                placeholder="Optional custom error code (e.g. 6002 or 0x1772)"
              />
              <input
                id="idlTxInput"
                type="text"
                placeholder="Optional Base64 tx to match 8-byte instruction discriminators"
              />
              <button type="submit" class="btn btn-primary">Decode Anchor IDL</button>
            </div>
          </form>

          <div id="idlResultBox" class="stack hidden" style="margin-top:16px;"></div>
        </section>

        <section id="panel-guard" class="panel">
          <div class="panel-header">
            <div>
              <h2>Transaction Guard</h2>
              <p class="muted">Offline pre-sign policy check. No wallet, RPC or SOL needed.</p>
            </div>
          </div>
          <div class="guard-demo-row">
            <button type="button" class="btn btn-ghost" data-guard-demo="memo">Try harmless memo</button>
            <button type="button" class="btn btn-ghost" data-guard-demo="transfer">Try 1 SOL transfer</button>
            <button type="button" class="btn btn-ghost" data-guard-demo="approval">Try token delegate approval</button>
          </div>
          <form id="guardForm" class="stack">
            <label for="guardTx">Base64 legacy or v0 transaction (unsigned recommended)</label>
            <textarea id="guardTx" rows="4" required placeholder="Paste transaction bytes or load a synthetic demo..."></textarea>
            <div class="guard-demo-row">
              <label class="field-inline"><span>Explicit transfer cap (SOL)</span><input id="guardLimit" type="text" inputmode="decimal" value="0.1" required /></label>
              <button type="submit" class="btn btn-primary">Check transaction</button>
            </div>
            <p class="muted small">Never paste a private key or seed phrase. This check is not a safety guarantee; transaction data is sent to the SolTrace server for parsing.</p>
          </form>
          <div id="guardResult" class="stack hidden" aria-live="polite"></div>
        </section>

        <!-- LOADING / ERROR BANNER -->
        <div id="statusBanner" class="status-banner hidden"></div>

        <!-- RESULTS DASHBOARD -->
        <section id="resultsSection" class="results hidden">
          <div class="results-header">
            <div>
              <span id="resultModeBadge" class="badge"></span>
              <h2 id="resultTitle">Transaction Analysis</h2>
            </div>
            <div id="resultActions" class="result-actions"></div>
          </div>

          <!-- KPI CARDS -->
          <div id="kpiGrid" class="kpi-grid"></div>

          <!-- ERROR DIAGNOSIS -->
          <div id="diagnosisCard" class="diagnosis-card hidden"></div>

          <!-- COMPUTE-UNIT OPTIMIZATION ADVISOR -->
          <div id="advisorCard" class="card hidden">
            <div class="card-header">
              <h3>Compute-Unit (CU) Optimization Advisor</h3>
              <span class="badge">v2</span>
            </div>
            <div id="advisorBody" class="stack"></div>
          </div>

          <!-- GENERATED BASE64 (SANDBOX) -->
          <div id="sandboxPayloadCard" class="card hidden">
            <div class="card-header">
              <h3>Generated VersionedTransaction (Base64)</h3>
              <button id="loadIntoSimBtn" class="btn btn-ghost btn-sm">Open in Pre-Flight Simulator</button>
            </div>
            <pre id="sandboxBase64Pre" class="code-box compact"></pre>
          </div>

          <div class="two-col">
            <!-- COMPUTE UNIT PROFILER -->
            <div class="card">
              <div class="card-header">
                <h3>Compute-Unit (CU) Profiler</h3>
                <span id="cuBudgetLabel" class="muted small"></span>
              </div>
              <div id="cuProfilerBody"></div>
            </div>

            <!-- DECODED INSTRUCTIONS -->
            <div class="card">
              <div class="card-header">
                <h3>Top-Level Instructions</h3>
                <span id="ixCountLabel" class="muted small"></span>
              </div>
              <div id="instructionsBody"></div>
            </div>
          </div>

          <!-- BALANCE DIFFS (INSPECT MODE) -->
          <div id="diffsCard" class="card hidden">
            <div class="card-header">
              <h3>SOL &amp; SPL Token Balance Diffs</h3>
            </div>
            <div id="diffsBody"></div>
          </div>

          <!-- CPI EXECUTION TREE -->
          <div class="card">
            <div class="card-header">
              <h3>CPI Execution Trace</h3>
              <span id="traceMetaLabel" class="muted small"></span>
            </div>
            <div id="cpiTreeBody"></div>
          </div>

          <!-- RAW LOGS -->
          <details class="card">
            <summary class="card-header clickable">
              <h3>Raw Solana Runtime Logs</h3>
              <span id="rawLogCountLabel" class="muted small"></span>
            </summary>
            <pre id="rawLogsPre" class="code-box"></pre>
          </details>
        </section>
      </main>

      <footer class="footer">
        <span>Built for Superteam Vietnam Build Station: Winter Challenge · 100% Free Public Solana RPCs</span>
        <a href="https://github.com/joshuaikechukwuodoh/soltrace" target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </div>

    <script src="/app.js"></script>
  </body>
</html>
`;
var APP_JS = `const clusterSelect = document.getElementById("clusterSelect");
const customRpcInput = document.getElementById("customRpcInput");
const statusBanner = document.getElementById("statusBanner");
const resultsSection = document.getElementById("resultsSection");
const samplesBar = document.getElementById("samplesBar");

let lastSandboxBase64 = "";

// Tab switching
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(\`panel-\${btn.dataset.tab}\`).classList.add("active");
    if (btn.dataset.tab === "guard") resultsSection.classList.add("hidden");
  });
});

function showStatus(message, isError = false) {
  statusBanner.textContent = message;
  statusBanner.classList.remove("hidden", "error");
  if (isError) statusBanner.classList.add("error");
}

function hideStatus() {
  statusBanner.classList.add("hidden");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shortAddr(addr) {
  if (!addr || addr.length < 12) return addr || "";
  return \`\${addr.slice(0, 6)}...\${addr.slice(-6)}\`;
}

async function postJson(url, payload) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error?.message || \`Request failed (\${res.status})\`);
  }
  return json.data;
}

// Transaction Guard: three deterministic offline samples; never signs/broadcasts.
const guardForm = document.getElementById("guardForm");
const guardTx = document.getElementById("guardTx");
const guardResult = document.getElementById("guardResult");
let guardCheckId = 0;
async function checkGuard() {
  const checkId = ++guardCheckId;
  guardResult.classList.remove("hidden");
  guardResult.textContent = "Checking transaction structure and policy...";
  try {
    const result = await postJson("/api/guard", {transaction:guardTx.value, maxTransferSol:document.getElementById("guardLimit").value.trim()});
    if (checkId !== guardCheckId) return;
    const verdict = {BLOCK:"Blocked by policy",REVIEW:"Manual review required",NO_FLAGS:"No flags in static check"}[result.verdict];
    const tone = {BLOCK:"tag-err",REVIEW:"tag-warn",NO_FLAGS:"tag-ok"}[result.verdict];
    guardResult.innerHTML = \`<article class="card guard-report"><div class="card-header"><h3>\${escapeHtml(verdict)}</h3><span class="scenario-tag \${tone}">\${escapeHtml(result.verdict)}</span></div>
      <div class="guard-metrics"><div><span class="muted small">Explicit transfers (lamports)</span><strong>\${escapeHtml(result.totalExplicitTransferLamports)}</strong></div><div><span class="muted small">Policy limit (lamports)</span><strong>\${escapeHtml(result.transferLimitLamports)}</strong></div><div><span class="muted small">Signature slots populated</span><strong>\${result.signaturesPresent} / \${result.requiredSignatures}</strong></div></div>
      <p class="muted small">Fee payer: <code>\${escapeHtml(result.feePayer)}</code> · Version: \${escapeHtml(result.version)}</p>
      <h3>Policy findings</h3>\${result.findings.length ? result.findings.map(f=>\`<div class="guard-finding"><span class="scenario-tag \${f.severity==="block"?"tag-err":"tag-warn"}">\${escapeHtml(f.severity.toUpperCase())}</span><div><strong>\${escapeHtml(f.code)}\${f.instruction===null? "" : \` · Instruction \${f.instruction+1}\`}</strong><p>\${escapeHtml(f.message)}</p></div></div>\`).join("") : '<p class="muted">No configured policy flags were triggered.</p>'}
      <h3>Decoded instructions</h3>\${result.instructions.map(ix=>\`<div class="guard-instruction"><strong>\${ix.index+1}. \${escapeHtml(ix.action)}</strong><p class="muted small">\${escapeHtml(ix.programName)} · \${escapeHtml(ix.programId)}</p>\${ix.accounts.map(a=>\`<div class="muted small"><code>\${escapeHtml(a)}</code></div>\`).join("")}</div>\`).join("")}
      <p class="muted small">\${escapeHtml(result.limitations)}</p></article>\`;
  } catch (e) {
    if (checkId === guardCheckId) guardResult.textContent = e.message;
  }
}
guardForm.addEventListener("submit", e=>{e.preventDefault();checkGuard();});
document.querySelectorAll("[data-guard-demo]").forEach(button=>button.addEventListener("click",async()=>{
  const id = ++guardCheckId;
  guardResult.classList.remove("hidden"); guardResult.textContent = "Loading synthetic sample...";
  try {
    const response = await fetch(\`/api/guard/demo/\${button.dataset.guardDemo}\`);
    const raw = await response.json();
    if (id !== guardCheckId) return;
    if (!response.ok) throw new Error(raw.error?.message || "Demo failed.");
    guardTx.value = raw.data.transaction;
    await checkGuard();
  } catch (e) { if (id === guardCheckId) guardResult.textContent = e.message; }
}));

// Live Devnet Sandbox buttons
document.querySelectorAll("[data-scenario]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const scenario = btn.dataset.scenario;
    showStatus(\`Building & pre-flight simulating "\${scenario}" on live Solana Devnet RPC...\`);
    try {
      const data = await postJson("/api/sandbox", { scenario });
      hideStatus();
      renderResult(data);
    } catch (err) {
      showStatus(err.message, true);
    }
  });
});

// Inspect Signature form
document.getElementById("inspectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const signature = document.getElementById("signatureInput").value.trim();
  if (!signature) return;
  const cluster = clusterSelect.value;
  const rpcUrl = customRpcInput.value.trim() || undefined;
  showStatus(\`Fetching and decoding transaction on \${cluster}...\`);
  try {
    const data = await postJson("/api/inspect", { signature, cluster, rpcUrl });
    hideStatus();
    renderResult(data);
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Load Live Signatures
document.getElementById("loadSamplesBtn").addEventListener("click", async () => {
  const cluster = clusterSelect.value;
  const rpcUrl = customRpcInput.value.trim();
  showStatus(\`Fetching latest confirmed transactions from \${cluster}...\`);
  try {
    const query = new URLSearchParams({ cluster });
    if (rpcUrl) query.set("rpcUrl", rpcUrl);
    const res = await fetch(\`/api/samples?\${query.toString()}\`);
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || "Could not load samples");
    hideStatus();

    const samples = json.data || [];
    if (!samples.length) {
      samplesBar.innerHTML = \`<span class="muted small">No recent signatures returned from \${escapeHtml(cluster)}.</span>\`;
      samplesBar.classList.remove("hidden");
      return;
    }

    samplesBar.innerHTML =
      \`<span class="muted small">Live \${escapeHtml(cluster)} txs (click to inspect):</span>\` +
      samples
        .map(
          (s) =>
            \`<button type="button" class="sample-chip" data-sig="\${escapeHtml(s.signature)}">\${escapeHtml(
              shortAddr(s.signature)
            )} · slot \${s.slot}</button>\`
        )
        .join("");
    samplesBar.classList.remove("hidden");

    samplesBar.querySelectorAll(".sample-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.getElementById("signatureInput").value = chip.dataset.sig;
        document.getElementById("inspectForm").dispatchEvent(new Event("submit"));
      });
    });
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Pre-flight Base64 Simulation form
document.getElementById("simulateForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const transaction = document.getElementById("base64Input").value.trim();
  if (!transaction) return;
  const cluster = clusterSelect.value;
  const rpcUrl = customRpcInput.value.trim() || undefined;
  const replaceRecentBlockhash = document.getElementById("replaceBlockhashCheck").checked;
  showStatus(\`Running pre-flight simulateTransaction on \${cluster}...\`);
  try {
    const data = await postJson("/api/simulate", {
      transaction,
      cluster,
      rpcUrl,
      replaceRecentBlockhash,
    });
    hideStatus();
    renderResult(data);
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Load Sample Anchor IDL
document.getElementById("loadSampleIdlBtn").addEventListener("click", async () => {
  showStatus("Loading sample Anchor Escrow IDL...");
  try {
    const res = await fetch("/api/idl/sample");
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || "Could not load sample IDL");
    hideStatus();
    document.getElementById("idlJsonInput").value = JSON.stringify(json.data.idl, null, 2);
    document.getElementById("idlErrorCodeInput").value = String(json.data.sampleErrorCode);
    document.getElementById("idlForm").dispatchEvent(new Event("submit"));
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Decode Anchor IDL form
document.getElementById("idlForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const idl = document.getElementById("idlJsonInput").value.trim();
  const errorCode = document.getElementById("idlErrorCodeInput").value.trim() || undefined;
  const transaction = document.getElementById("idlTxInput").value.trim() || undefined;
  if (!idl) return;

  showStatus("Decoding Anchor IDL discriminators & custom error codes...");
  try {
    const data = await postJson("/api/idl/decode", { idl, errorCode, transaction });
    hideStatus();
    const box = document.getElementById("idlResultBox");
    let html = "";

    if (data.matchedError) {
      html += \`
        <div class="diagnosis-card">
          <h3>Matched Custom Anchor Error: \${escapeHtml(data.matchedError.name)} (\${data.matchedError.code})</h3>
          <div class="mono muted">Program: \${escapeHtml(data.programName)} · Hex: 0x\${data.matchedError.code.toString(16)}</div>
          <p>\${escapeHtml(data.matchedError.msg)}</p>
        </div>\`;
    }

    if (data.matchedInstructions && data.matchedInstructions.length) {
      html += \`
        <div class="card">
          <div class="card-header"><h3>Matched Transaction Instructions</h3></div>
          \${data.matchedInstructions
            .map(
              (m) => \`
            <div class="ix-item">
              <div class="ix-top">
                <strong>Instruction #\${m.instructionIndex + 1} · \${escapeHtml(m.anchorName)}</strong>
                <span class="mono muted">disc: 0x\${escapeHtml(m.discriminatorHex)}</span>
              </div>
              <div class="muted small">Accounts: \${escapeHtml(m.expectedAccounts.join(", ") || "none")}</div>
            </div>\`
            )
            .join("")}
        </div>\`;
    }

    html += \`
      <div class="two-col">
        <div class="card">
          <div class="card-header">
            <h3>Instruction Discriminators (\${escapeHtml(data.programName)})</h3>
            <span class="muted small">\${data.instructionCount} instruction(s)</span>
          </div>
          \${
            (data.allInstructions || []).length
              ? \`<table class="diff-table">
                  <thead><tr><th>Instruction</th><th>8-Byte Discriminator (Hex)</th><th>Accounts</th></tr></thead>
                  <tbody>
                    \${data.allInstructions
                      .map(
                        (ix) => \`
                      <tr>
                        <td><strong>\${escapeHtml(ix.name)}</strong></td>
                        <td class="mono">0x\${escapeHtml(ix.discriminatorHex)}</td>
                        <td class="muted small">\${escapeHtml(ix.accounts.join(", ") || "—")}</td>
                      </tr>\`
                      )
                      .join("")}
                  </tbody>
                </table>\`
              : \`<p class="muted">No instructions defined in IDL.</p>\`
          }
        </div>
        <div class="card">
          <div class="card-header">
            <h3>Custom Error Catalog</h3>
            <span class="muted small">\${data.errorCount} error(s)</span>
          </div>
          \${
            (data.allErrors || []).length
              ? \`<table class="diff-table">
                  <thead><tr><th>Code</th><th>Name</th><th>Message</th></tr></thead>
                  <tbody>
                    \${data.allErrors
                      .map(
                        (er) => \`
                      <tr>
                        <td class="mono">\${er.code} (\${escapeHtml(er.hex)})</td>
                        <td><strong>\${escapeHtml(er.name)}</strong></td>
                        <td class="muted small">\${escapeHtml(er.msg)}</td>
                      </tr>\`
                      )
                      .join("")}
                  </tbody>
                </table>\`
              : \`<p class="muted">No custom errors defined in IDL.</p>\`
          }
        </div>
      </div>\`;

    box.innerHTML = html;
    box.classList.remove("hidden");
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Copy generated sandbox tx into Simulator tab
document.getElementById("loadIntoSimBtn").addEventListener("click", () => {
  if (!lastSandboxBase64) return;
  document.getElementById("base64Input").value = lastSandboxBase64;
  document.querySelector('[data-tab="simulate"]').click();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

function renderCpiNode(node) {
  const statusTag =
    node.status === "success"
      ? \`<span class="scenario-tag tag-ok">success</span>\`
      : node.status === "failed"
        ? \`<span class="scenario-tag tag-err">failed</span>\`
        : \`<span class="scenario-tag tag-warn">unknown</span>\`;

  const cuText =
    node.computeUnitsConsumed !== null
      ? \`<span class="mono muted">\${node.computeUnitsConsumed.toLocaleString()} CU</span>\`
      : "";

  const logsHtml = (node.logs || [])
    .map((line) => \`<div class="cpi-log">\${escapeHtml(line)}</div>\`)
    .join("");

  const errHtml = node.errorMessage
    ? \`<div class="cpi-log" style="color:#f87171;">Error: \${escapeHtml(node.errorMessage)}</div>\`
    : "";

  const childrenHtml = (node.children || []).map(renderCpiNode).join("");

  return \`
    <div class="cpi-node">
      <div class="cpi-header">
        <strong>\${escapeHtml(node.programName)}</strong>
        <span class="mono muted">[depth \${node.depth}]</span>
        \${statusTag}
        \${cuText}
      </div>
      \${logsHtml}
      \${errHtml}
      \${childrenHtml}
    </div>
  \`;
}

function renderResult(data) {
  resultsSection.classList.remove("hidden");

  document.getElementById("resultModeBadge").textContent =
    data.mode === "inspect" ? \`ON-CHAIN · \${data.cluster}\` : \`PRE-FLIGHT SIMULATION · \${data.cluster}\`;
  document.getElementById("resultTitle").textContent =
    data.scenarioLabel ||
    (data.signature ? \`Signature \${shortAddr(data.signature)}\` : "Pre-Flight Simulation Result");

  const actionsEl = document.getElementById("resultActions");
  actionsEl.innerHTML = data.explorerUrl
    ? \`<a href="\${escapeHtml(data.explorerUrl)}" target="_blank" rel="noreferrer">View on Solana Explorer ↗</a>\`
    : "";

  // KPIs
  const cuPct = ((data.computeUnitsConsumed / 200000) * 100).toFixed(1);
  const kpis = [
    {
      label: "Execution Status",
      value: data.status === "success" ? "SUCCESS" : "FAILED",
      cls: data.status === "success" ? "ok" : "fail",
    },
    {
      label: "Compute Units",
      value: \`\${Number(data.computeUnitsConsumed || 0).toLocaleString()} CU\`,
      cls: "",
    },
    {
      label: "Tx Version",
      value: data.version === "legacy" ? "Legacy" : \`v\${data.version}\`,
      cls: "",
    },
    {
      label: "Max CPI Depth",
      value: String(data.trace?.maxDepth ?? 0),
      cls: "",
    },
  ];

  if (data.mode === "inspect") {
    kpis.splice(2, 0, {
      label: "Network Fee",
      value: \`\${data.feeSol} SOL\`,
      cls: "",
    });
  }

  document.getElementById("kpiGrid").innerHTML = kpis
    .map(
      (k) => \`
      <div class="kpi-card">
        <div class="kpi-label">\${escapeHtml(k.label)}</div>
        <div class="kpi-value \${k.cls}">\${escapeHtml(k.value)}</div>
      </div>\`
    )
    .join("");

  // Error Diagnosis
  const diagEl = document.getElementById("diagnosisCard");
  if (data.errorDiagnosis) {
    const d = data.errorDiagnosis;
    diagEl.innerHTML = \`
      <h3>\${escapeHtml(d.title)}</h3>
      <div class="mono muted">Code: \${escapeHtml(d.code)}\${
        d.programName ? \` · Program: \${escapeHtml(d.programName)}\` : ""
      }\${typeof d.instructionIndex === "number" ? \` · Instruction #\${d.instructionIndex + 1}\` : ""}</div>
      <p>\${escapeHtml(d.explanation)}</p>
      <div class="diagnosis-fix"><strong>Recommended Fix:</strong> \${escapeHtml(d.suggestion)}</div>
    \`;
    diagEl.classList.remove("hidden");
  } else {
    diagEl.classList.add("hidden");
  }

  // CU Optimization Advisor
  const advisorCard = document.getElementById("advisorCard");
  const tips = data.optimizations || [];
  if (tips.length) {
    document.getElementById("advisorBody").innerHTML = tips
      .map(
        (t) => \`
        <div class="advisor-item \${escapeHtml(t.severity)}">
          <div class="advisor-title">\${escapeHtml(t.title)}</div>
          <div class="muted">\${escapeHtml(t.detail)}</div>
        </div>\`
      )
      .join("");
    advisorCard.classList.remove("hidden");
  } else {
    advisorCard.classList.add("hidden");
  }

  // Sandbox base64 box
  const sbCard = document.getElementById("sandboxPayloadCard");
  if (data.base64Transaction) {
    lastSandboxBase64 = data.base64Transaction;
    document.getElementById("sandboxBase64Pre").textContent = data.base64Transaction;
    sbCard.classList.remove("hidden");
  } else {
    sbCard.classList.add("hidden");
  }

  // CU Profiler
  document.getElementById("cuBudgetLabel").textContent = \`\${cuPct}% of 200k default limit\`;
  const cuList = data.trace?.programCompute || [];
  document.getElementById("cuProfilerBody").innerHTML = cuList.length
    ? cuList
        .map(
          (p) => \`
        <div class="cu-row">
          <div class="cu-row-top">
            <span><strong>\${escapeHtml(p.programName)}</strong> <span class="muted small">(\${p.invocations}x)</span></span>
            <span class="mono">\${p.totalComputeUnits.toLocaleString()} CU (\${p.sharePercent}%)</span>
          </div>
          <div class="cu-bar-track">
            <div class="cu-bar-fill" style="width: \${Math.max(p.sharePercent, p.totalComputeUnits > 0 ? 4 : 0)}%"></div>
          </div>
        </div>\`
        )
        .join("")
    : \`<p class="muted">No compute-unit consumption logs emitted (transaction may have failed before BPF execution).</p>\`;

  // Instructions
  const ixs = data.instructions || [];
  document.getElementById("ixCountLabel").textContent = \`\${ixs.length} instruction(s)\`;
  document.getElementById("instructionsBody").innerHTML = ixs.length
    ? ixs
        .map(
          (ix) => \`
        <div class="ix-item">
          <div class="ix-top">
            <strong>#\${ix.index + 1} · \${escapeHtml(ix.programName)}</strong>
            <span class="badge">\${escapeHtml(ix.parsedType || ix.category)}</span>
          </div>
          <div class="mono muted" style="margin-top:4px;">\${escapeHtml(ix.programId)}</div>
        </div>\`
        )
        .join("")
    : \`<p class="muted">No instructions decoded.</p>\`;

  // Balance Diffs
  const diffsCard = document.getElementById("diffsCard");
  if (data.mode === "inspect" && ((data.solDiffs || []).length || (data.tokenDiffs || []).length)) {
    let html = "";
    if ((data.solDiffs || []).length) {
      html += \`
        <table class="diff-table">
          <thead>
            <tr>
              <th>Account</th>
              <th>Roles</th>
              <th>Before (lamports)</th>
              <th>After (lamports)</th>
              <th>SOL Delta</th>
            </tr>
          </thead>
          <tbody>
            \${data.solDiffs
              .map(
                (r) => \`
              <tr>
                <td class="mono">\${escapeHtml(shortAddr(r.address))}</td>
                <td class="muted small">\${r.isSigner ? "Signer " : ""}\${r.isWritable ? "Writable" : "Read-Only"}</td>
                <td class="mono">\${r.beforeLamports.toLocaleString()}</td>
                <td class="mono">\${r.afterLamports.toLocaleString()}</td>
                <td class="\${r.deltaSol >= 0 ? "delta-pos" : "delta-neg"}">\${r.deltaSol >= 0 ? "+" : ""}\${r.deltaSol} SOL</td>
              </tr>\`
              )
              .join("")}
          </tbody>
        </table>\`;
    }
    if ((data.tokenDiffs || []).length) {
      html += \`
        <h3 style="margin:14px 0 8px;">SPL Token Changes</h3>
        <table class="diff-table">
          <thead>
            <tr>
              <th>Owner</th>
              <th>Token Mint</th>
              <th>Before</th>
              <th>After</th>
              <th>Delta</th>
            </tr>
          </thead>
          <tbody>
            \${data.tokenDiffs
              .map(
                (t) => \`
              <tr>
                <td class="mono">\${escapeHtml(shortAddr(t.owner))}</td>
                <td class="mono">\${escapeHtml(shortAddr(t.mint))}</td>
                <td class="mono">\${escapeHtml(t.beforeAmount)}</td>
                <td class="mono">\${escapeHtml(t.afterAmount)}</td>
                <td class="\${t.deltaAmount >= 0 ? "delta-pos" : "delta-neg"}">\${t.deltaAmount >= 0 ? "+" : ""}\${t.deltaAmount}</td>
              </tr>\`
              )
              .join("")}
          </tbody>
        </table>\`;
    }
    document.getElementById("diffsBody").innerHTML = html;
    diffsCard.classList.remove("hidden");
  } else {
    diffsCard.classList.add("hidden");
  }

  // CPI Tree
  const invocations = data.trace?.invocations || [];
  document.getElementById("traceMetaLabel").textContent = \`\${invocations.length} root call(s)\`;
  document.getElementById("cpiTreeBody").innerHTML = invocations.length
    ? invocations.map(renderCpiNode).join("")
    : \`<p class="muted">No program invocations recorded in runtime logs.</p>\`;

  // Raw Logs
  const rawLogs = data.rawLogs || [];
  document.getElementById("rawLogCountLabel").textContent = \`\${rawLogs.length} line(s)\`;
  document.getElementById("rawLogsPre").textContent = rawLogs.length
    ? rawLogs.join("\\n")
    : "(No logs returned by RPC)";

  resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}
`;
var STYLES_CSS = `:root {
  --bg: #f2f0eb;
  --surface: #ffffff;
  --surface-2: #f8f6f0;
  --border: #e0dcd1;
  --text: #1c1917;
  --muted: #57534e;
  --accent: #facc15;
  --accent-strong: #eab308;
  --accent-2: #d97706;
  --danger: #b91c1c;
  --danger-bg: #fef2f2;
  --warn: #a16207;
  --warn-bg: #fef9c3;
  --ok: #15803d;
  --ok-bg: #dcfce7;
  --shadow: 0 1px 3px rgba(28, 25, 23, 0.06), 0 1px 2px rgba(28, 25, 23, 0.04);
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --sans: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: var(--sans);
  background: radial-gradient(circle at top right, rgba(250, 204, 21, 0.18), transparent 36%),
    radial-gradient(circle at top left, rgba(234, 179, 8, 0.12), transparent 32%), var(--bg);
  color: var(--text);
  min-height: 100vh;
}

.app-shell {
  max-width: 1180px;
  margin: 0 auto;
  padding: 20px 20px 40px;
}

.topbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--border);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  width: 42px;
  height: 42px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 16px;
  color: #1c1917;
  background: linear-gradient(135deg, #fde047, var(--accent-strong));
  border: 1px solid #ca8a04;
  box-shadow: var(--shadow);
}

h1 {
  margin: 0;
  font-size: 22px;
  letter-spacing: -0.02em;
}

h2 {
  margin: 0 0 6px;
  font-size: 18px;
}

h3 {
  margin: 0;
  font-size: 15px;
}

.subtitle,
.muted {
  margin: 0;
  color: var(--muted);
  font-size: 13.5px;
}

.small {
  font-size: 12px;
}

.cluster-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.field-inline {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--muted);
}

select,
input,
textarea {
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 12px;
  font-size: 13.5px;
  font-family: inherit;
}

textarea,
code,
pre {
  font-family: var(--mono);
}

input:focus,
select:focus,
textarea:focus {
  outline: none;
  border-color: var(--accent-strong);
  box-shadow: 0 0 0 3px rgba(250, 204, 21, 0.28);
}

#customRpcInput {
  width: 240px;
}

.tabs {
  display: flex;
  gap: 8px;
  margin-top: 22px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 10px;
  flex-wrap: wrap;
}

.tab {
  background: transparent;
  color: var(--muted);
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 9px 14px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
}

.tab:hover {
  color: var(--text);
  background: rgba(250, 204, 21, 0.16);
}

.tab.active {
  color: #1c1917;
  background: var(--accent);
  border-color: #ca8a04;
  box-shadow: var(--shadow);
}

.badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--warn-bg);
  color: var(--warn);
  border: 1px solid rgba(202, 138, 4, 0.35);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.tab.active .badge {
  background: #1c1917;
  color: #fde047;
  border-color: #1c1917;
}

.panel {
  display: none;
  margin-top: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 20px;
  box-shadow: var(--shadow);
}

.panel.active {
  display: block;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.sandbox-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 14px;
}

.scenario-card {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.scenario-card p {
  flex: 1;
}

.scenario-tag {
  align-self: flex-start;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  text-transform: uppercase;
}

.tag-ok {
  background: var(--ok-bg);
  color: var(--ok);
}

.tag-err {
  background: var(--danger-bg);
  color: var(--danger);
}

.tag-warn {
  background: var(--warn-bg);
  color: var(--warn);
}

.btn {
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 10px 14px;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.08s ease, box-shadow 0.15s ease;
}

.btn:hover {
  filter: brightness(0.97);
}

.btn:active {
  transform: translateY(1px);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background: linear-gradient(135deg, #fde047, var(--accent-strong));
  border-color: #ca8a04;
  color: #1c1917;
  box-shadow: var(--shadow);
}

.btn-secondary {
  background: var(--surface);
  border-color: #d6c58a;
  color: var(--text);
}

.btn-secondary:hover {
  background: #fef9c3;
}

.btn-ghost {
  background: var(--surface-2);
  border-color: var(--border);
  color: var(--text);
}

.btn-ghost:hover {
  background: #fef9c3;
  border-color: #ca8a04;
}

.btn-sm {
  padding: 6px 10px;
  font-size: 12px;
}

.input-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.input-row input {
  flex: 1;
  min-width: 260px;
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--muted);
}

.samples-bar {
  margin-top: 14px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.sample-chip {
  background: var(--surface-2);
  border: 1px solid var(--border);
  color: var(--text);
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 12px;
  font-family: var(--mono);
  cursor: pointer;
}

.sample-chip:hover {
  background: #fef9c3;
  border-color: #ca8a04;
}

.status-banner {
  margin-top: 16px;
  padding: 12px 16px;
  border-radius: 10px;
  font-size: 13.5px;
  border: 1px solid #e5d283;
  background: #fefce8;
  color: #713f12;
}

.status-banner.error {
  border-color: #fca5a5;
  background: var(--danger-bg);
  color: var(--danger);
}

.hidden {
  display: none !important;
}

.results {
  margin-top: 22px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.results-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.result-actions a {
  color: #a16207;
  text-decoration: none;
  font-size: 13px;
  font-weight: 700;
}

.result-actions a:hover {
  text-decoration: underline;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}

.kpi-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-top: 3px solid var(--accent-strong);
  border-radius: 10px;
  padding: 14px;
  box-shadow: var(--shadow);
}

.kpi-label {
  font-size: 11.5px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--muted);
}

.kpi-value {
  margin-top: 6px;
  font-size: 20px;
  font-weight: 700;
  font-family: var(--mono);
}

.kpi-value.ok {
  color: var(--ok);
}

.kpi-value.fail {
  color: var(--danger);
}

.diagnosis-card {
  background: var(--danger-bg);
  border: 1px solid #fca5a5;
  border-radius: 12px;
  padding: 16px 18px;
}

.diagnosis-card h3 {
  color: #991b1b;
  margin-bottom: 6px;
  font-size: 16px;
}

.diagnosis-card p {
  margin: 6px 0;
  font-size: 13.5px;
  line-height: 1.5;
  color: #450a0a;
}

.diagnosis-fix {
  margin-top: 10px;
  padding: 10px 12px;
  background: #fffbeb;
  border-radius: 8px;
  border-left: 3px solid var(--accent-strong);
  color: #1c1917;
  font-size: 13px;
}

.two-col {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 16px;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px;
  box-shadow: var(--shadow);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.clickable {
  cursor: pointer;
  list-style: none;
}

.cu-row {
  margin-bottom: 12px;
}

.cu-row-top {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  margin-bottom: 5px;
}

.cu-bar-track {
  height: 9px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 999px;
  overflow: hidden;
}

.cu-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--accent), var(--accent-2));
  border-radius: 999px;
}

.ix-item {
  padding: 10px 12px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 8px;
  margin-bottom: 8px;
  font-size: 13px;
}

.ix-top {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: center;
}

.mono {
  font-family: var(--mono);
  font-size: 12px;
}

.cpi-node {
  border-left: 2px solid #e5d283;
  padding-left: 12px;
  margin: 8px 0;
}

.cpi-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.cpi-log {
  margin: 4px 0 0 8px;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--muted);
  word-break: break-word;
}

.diff-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}

.diff-table th,
.diff-table td {
  text-align: left;
  padding: 8px 10px;
  border-bottom: 1px solid var(--border);
}

.diff-table th {
  color: var(--muted);
  font-weight: 600;
}

.delta-pos {
  color: var(--ok);
  font-family: var(--mono);
  font-weight: 600;
}

.delta-neg {
  color: var(--danger);
  font-family: var(--mono);
  font-weight: 600;
}

.code-box {
  background: var(--surface-2);
  color: #1c1917;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px;
  font-size: 12px;
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-all;
  margin: 0;
  max-height: 360px;
  overflow-y: auto;
}

.code-box.compact {
  max-height: 110px;
}

.advisor-item {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  font-size: 13px;
}

.advisor-item.warn {
  border-left: 3px solid var(--accent-2);
  background: #fffbeb;
}

.advisor-item.good {
  border-left: 3px solid var(--ok);
  background: #f0fdf4;
}

.advisor-item.info {
  border-left: 3px solid #2563eb;
  background: #eff6ff;
}

.advisor-title {
  font-weight: 700;
  margin-bottom: 4px;
}

.footer {
  margin-top: 32px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12.5px;
  color: var(--muted);
}

.footer a {
  color: #a16207;
  font-weight: 600;
  text-decoration: none;
}

.footer a:hover {
  text-decoration: underline;
}
.guard-demo-row { display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin:12px 0; }
.guard-report { margin-top:16px; overflow-wrap:anywhere; }
.guard-metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; margin:16px 0; }
.guard-metrics > div { border:1px solid rgba(148,163,184,.25); border-radius:8px; padding:12px; }
.guard-metrics strong { display:block; font-size:1.15rem; margin-top:5px; }
.guard-finding { display:flex; align-items:flex-start; gap:12px; padding:12px 0; border-top:1px solid rgba(148,163,184,.2); }
.guard-finding p,.guard-instruction p { margin:4px 0; }
.guard-instruction { padding:12px 0; border-top:1px solid rgba(148,163,184,.2); }
`;

// src/app.ts
function parseCluster(value) {
  if (typeof value === "string" && isClusterId(value)) {
    return value;
  }
  return "devnet";
}
function createApp() {
  const app = new Hono2;
  app.get("/api/health", (c) => c.json({
    status: "ok",
    service: "soltrace",
    version: "0.3.0",
    clusters: Object.values(CLUSTERS).map(({ id, label }) => ({ id, label }))
  }));
  app.post("/api/guard", async (c) => {
    try {
      const body = await c.req.json();
      if (!body || typeof body.transaction !== "string")
        throw new Error("Field `transaction` (base64) is required.");
      if (body.maxTransferSol !== undefined && typeof body.maxTransferSol !== "string")
        throw new Error("Field `maxTransferSol` must be a decimal string.");
      return c.json({ data: guardTransaction(body.transaction, body.maxTransferSol) });
    } catch (error) {
      return c.json({ error: { message: error instanceof Error ? error.message : "Unable to check transaction." } }, 400);
    }
  });
  app.get("/api/guard/demo/:scenario", (c) => {
    const scenario = c.req.param("scenario");
    if (scenario !== "memo" && scenario !== "transfer" && scenario !== "approval")
      return c.json({ error: { message: "Unknown demo." } }, 400);
    return c.json({ data: { transaction: guardDemo(scenario) } });
  });
  app.get("/api/samples", async (c) => {
    const cluster = parseCluster(c.req.query("cluster"));
    const customRpcUrl = c.req.query("rpcUrl");
    try {
      const samples = await fetchLiveSamples(cluster, customRpcUrl);
      return c.json({ data: samples });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch live cluster samples.";
      return c.json({ error: { message } }, 502);
    }
  });
  app.post("/api/inspect", async (c) => {
    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: { message: "Invalid JSON request body." } }, 400);
    }
    const signature = typeof body.signature === "string" ? body.signature.trim() : "";
    if (!signature) {
      return c.json({ error: { message: "Field `signature` is required." } }, 400);
    }
    const cluster = parseCluster(body.cluster);
    const customRpcUrl = typeof body.rpcUrl === "string" ? body.rpcUrl : undefined;
    try {
      const result = await inspectTransaction(signature, cluster, customRpcUrl);
      return c.json({ data: result });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to inspect transaction.";
      const status = message.includes("not found") ? 404 : message.includes("Invalid") ? 400 : 502;
      return c.json({ error: { message } }, status);
    }
  });
  app.post("/api/simulate", async (c) => {
    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: { message: "Invalid JSON request body." } }, 400);
    }
    const base64Tx = typeof body.transaction === "string" ? body.transaction.trim() : "";
    if (!base64Tx) {
      return c.json({ error: { message: "Field `transaction` (base64) is required." } }, 400);
    }
    const cluster = parseCluster(body.cluster);
    const customRpcUrl = typeof body.rpcUrl === "string" ? body.rpcUrl : undefined;
    const replaceRecentBlockhash = typeof body.replaceRecentBlockhash === "boolean" ? body.replaceRecentBlockhash : true;
    try {
      const result = await simulateBase64Transaction(base64Tx, cluster, customRpcUrl, replaceRecentBlockhash);
      return c.json({ data: result });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to simulate transaction.";
      const status = message.includes("Invalid") || message.includes("empty") || message.includes("short") ? 400 : 502;
      return c.json({ error: { message } }, status);
    }
  });
  app.post("/api/sandbox", async (c) => {
    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: { message: "Invalid JSON request body." } }, 400);
    }
    const scenario = body.scenario;
    if (scenario !== "memo_and_compute_budget" && scenario !== "insufficient_sol_error" && scenario !== "unfunded_fee_payer") {
      return c.json({
        error: {
          message: "Invalid `scenario`. Expected one of: memo_and_compute_budget, insufficient_sol_error, unfunded_fee_payer."
        }
      }, 400);
    }
    try {
      const result = await runDevnetSandbox(scenario);
      return c.json({ data: result });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sandbox simulation failed.";
      return c.json({ error: { message } }, 502);
    }
  });
  app.get("/api/idl/sample", (c) => {
    const sampleInstructions = (SAMPLE_ANCHOR_IDL.instructions ?? []).map((ix) => ({
      name: ix.name,
      discriminatorHex: computeAnchorDiscriminatorHex(ix.name),
      accounts: (ix.accounts ?? []).map((a) => a.name)
    }));
    return c.json({
      data: {
        idl: SAMPLE_ANCHOR_IDL,
        sampleErrorCode: 6002,
        sampleInstructions
      }
    });
  });
  app.post("/api/idl/decode", async (c) => {
    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: { message: "Invalid JSON request body." } }, 400);
    }
    if (!body.idl) {
      return c.json({ error: { message: "Field `idl` (JSON object or string) is required." } }, 400);
    }
    try {
      const parsedIdl = parseAnchorIdl(body.idl);
      let ixDataList = [];
      if (typeof body.transaction === "string" && body.transaction.trim()) {
        const decoded = decodeWireTransaction(body.transaction);
        ixDataList = decoded.instructions.map((ix, index) => ({
          index,
          dataHex: ix.dataHex
        }));
      }
      const rawErrCode = body.errorCode;
      const customErrorCode = typeof rawErrCode === "number" ? rawErrCode : typeof rawErrCode === "string" && rawErrCode.trim() ? rawErrCode.trim().startsWith("0x") ? parseInt(rawErrCode.trim(), 16) : Number(rawErrCode.trim()) : undefined;
      const report = matchIdlAgainstData(parsedIdl, ixDataList, Number.isFinite(customErrorCode) ? customErrorCode : undefined);
      const allInstructions = Array.from(parsedIdl.instructionByDiscHex.entries()).map(([discriminatorHex, info]) => ({
        name: info.name,
        discriminatorHex,
        accounts: info.accounts
      }));
      const allErrors = Array.from(parsedIdl.errorByCode.entries()).map(([code, info]) => ({
        code,
        hex: `0x${code.toString(16)}`,
        name: info.name,
        msg: info.msg
      }));
      return c.json({
        data: {
          ...report,
          allInstructions,
          allErrors
        }
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to decode Anchor IDL.";
      return c.json({ error: { message } }, 400);
    }
  });
  app.get("/", (c) => c.html(INDEX_HTML));
  app.get("/styles.css", (c) => {
    c.header("Content-Type", "text/css; charset=utf-8");
    return c.body(STYLES_CSS);
  });
  app.get("/app.js", (c) => {
    c.header("Content-Type", "application/javascript; charset=utf-8");
    return c.body(APP_JS);
  });
  app.get("/favicon.ico", (c) => c.body(null, 204));
  app.onError((err, c) => {
    console.error("SolTrace error:", err);
    return c.json({ error: { message: err.message || "Internal server error" } }, 500);
  });
  return app;
}

// src/vercel-entry.ts
var app = createApp();
async function handler(req, res) {
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || "https";
  const host = req.headers.host || "localhost";
  const url = `${proto}://${host}${req.url || "/"}`;
  const method = req.method || "GET";
  let body;
  if (method !== "GET" && method !== "HEAD") {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    if (chunks.length > 0) {
      body = Buffer.concat(chunks);
    }
  }
  const headers = new Headers;
  for (const [key, val] of Object.entries(req.headers)) {
    if (typeof val === "string")
      headers.set(key, val);
    else if (Array.isArray(val))
      headers.set(key, val.join(", "));
  }
  const webReq = new Request(url, {
    method,
    headers,
    body: body ? new Uint8Array(body) : undefined
  });
  const webRes = await app.fetch(webReq);
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const buf = Buffer.from(await webRes.arrayBuffer());
  res.end(buf);
}
export {
  handler as default
};
