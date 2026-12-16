// \0rolldown/runtime.js
var e = Object.create, t = Object.defineProperty, n = Object.getOwnPropertyDescriptor, r = Object.getOwnPropertyNames, i = Object.getPrototypeOf, a = Object.prototype.hasOwnProperty, o = (e, t) => () => (t || (e((t = { exports: {} }).exports, t, t.exports), e = null), t.exports), s = (e, i, o, s) => {
	if (i && typeof i == "object" || typeof i == "function") for (let c of r(i)) !a.call(e, c) && c !== o && (s = n(i, c), t(e, c, {
		get: s && s.get && !s.configurable ? s.get : () => i[c],
		enumerable: !s || s.enumerable
	}));
	return e;
}, c = (n, r, o) => (o = n == null ? {} : e(i(n)), s(r || !n || !n.__esModule || !a.call(n, "default") ? t(o, "default", {
	value: n,
	enumerable: !0
}) : o, n)), l = /* @__PURE__ */ o(((e) => {
	var t = Symbol.for("react.transitional.element"), n = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), i = Symbol.for("react.strict_mode"), a = Symbol.for("react.profiler"), o = Symbol.for("react.consumer"), s = Symbol.for("react.context"), c = Symbol.for("react.forward_ref"), l = Symbol.for("react.suspense"), u = Symbol.for("react.memo"), d = Symbol.for("react.lazy"), f = Symbol.for("react.activity"), p = Symbol.for("react.view_transition"), m = Symbol.iterator;
	function h(e) {
		return typeof e != "object" || !e ? null : (e = m && e[m] || e["@@iterator"], typeof e == "function" ? e : null);
	}
	var g = {
		isMounted: function() {
			return !1;
		},
		enqueueForceUpdate: function() {},
		enqueueReplaceState: function() {},
		enqueueSetState: function() {}
	}, _ = Object.assign, v = {};
	function y(e, t, n) {
		this.props = e, this.context = t, this.refs = v, this.updater = n || g;
	}
	y.prototype.isReactComponent = {}, y.prototype.setState = function(e, t) {
		if (typeof e != "object" && typeof e != "function" && e != null) throw Error("takes an object of state variables to update or a function which returns an object of state variables.");
		this.updater.enqueueSetState(this, e, t, "setState");
	}, y.prototype.forceUpdate = function(e) {
		this.updater.enqueueForceUpdate(this, e, "forceUpdate");
	};
	function b() {}
	b.prototype = y.prototype;
	function x(e, t, n) {
		this.props = e, this.context = t, this.refs = v, this.updater = n || g;
	}
	var S = x.prototype = new b();
	S.constructor = x, _(S, y.prototype), S.isPureReactComponent = !0;
	var ee = Array.isArray;
	function C() {}
	var w = {
		H: null,
		A: null,
		T: null,
		S: null
	}, te = Object.prototype.hasOwnProperty;
	function T(e, n, r) {
		var i = r.ref;
		return {
			$$typeof: t,
			type: e,
			key: n,
			ref: i === void 0 ? null : i,
			props: r
		};
	}
	function E(e, t) {
		return T(e.type, t, e.props);
	}
	function D(e) {
		return typeof e == "object" && !!e && e.$$typeof === t;
	}
	function O(e) {
		var t = {
			"=": "=0",
			":": "=2"
		};
		return "$" + e.replace(/[=:]/g, function(e) {
			return t[e];
		});
	}
	var ne = /\/+/g;
	function re(e, t) {
		return typeof e == "object" && e && e.key != null ? O("" + e.key) : t.toString(36);
	}
	function ie(e) {
		switch (e.status) {
			case "fulfilled": return e.value;
			case "rejected": throw e.reason;
			default: switch (typeof e.status == "string" ? e.then(C, C) : (e.status = "pending", e.then(function(t) {
				e.status === "pending" && (e.status = "fulfilled", e.value = t);
			}, function(t) {
				e.status === "pending" && (e.status = "rejected", e.reason = t);
			})), e.status) {
				case "fulfilled": return e.value;
				case "rejected": throw e.reason;
			}
		}
		throw e;
	}
	function k(e, r, i, a, o) {
		var s = typeof e;
		(s === "undefined" || s === "boolean") && (e = null);
		var c = !1;
		if (e === null) c = !0;
		else switch (s) {
			case "bigint":
			case "string":
			case "number":
				c = !0;
				break;
			case "object": switch (e.$$typeof) {
				case t:
				case n:
					c = !0;
					break;
				case d: return c = e._init, k(c(e._payload), r, i, a, o);
			}
		}
		if (c) return o = o(e), c = a === "" ? "." + re(e, 0) : a, ee(o) ? (i = "", c != null && (i = c.replace(ne, "$&/") + "/"), k(o, r, i, "", function(e) {
			return e;
		})) : o != null && (D(o) && (o = E(o, i + (o.key == null || e && e.key === o.key ? "" : ("" + o.key).replace(ne, "$&/") + "/") + c)), r.push(o)), 1;
		c = 0;
		var l = a === "" ? "." : a + ":";
		if (ee(e)) for (var u = 0; u < e.length; u++) a = e[u], s = l + re(a, u), c += k(a, r, i, s, o);
		else if (u = h(e), typeof u == "function") for (e = u.call(e), u = 0; !(a = e.next()).done;) a = a.value, s = l + re(a, u++), c += k(a, r, i, s, o);
		else if (s === "object") {
			if (typeof e.then == "function") return k(ie(e), r, i, a, o);
			throw r = String(e), Error("Objects are not valid as a React child (found: " + (r === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : r) + "). If you meant to render a collection of children, use an array instead.");
		}
		return c;
	}
	function A(e, t, n) {
		if (e == null) return e;
		var r = [], i = 0;
		return k(e, r, "", "", function(e) {
			return t.call(n, e, i++);
		}), r;
	}
	function ae(e) {
		if (e._status === -1) {
			var t = (0, e._result)();
			t.then(function(n) {
				(e._status === 0 || e._status === -1) && (e._status = 1, e._result = n, t.status === void 0 && (t.status = "fulfilled", t.value = n));
			}, function(n) {
				(e._status === 0 || e._status === -1) && (e._status = 2, e._result = n, t.status === void 0 && (t.status = "rejected", t.reason = n));
			}), e._status === -1 && (e._status = 0, e._result = t);
		}
		if (e._status === 1) return e._result.default;
		throw e._result;
	}
	var j = typeof reportError == "function" ? reportError : function(e) {
		if (typeof window == "object" && typeof window.ErrorEvent == "function") {
			var t = new window.ErrorEvent("error", {
				bubbles: !0,
				cancelable: !0,
				message: typeof e == "object" && e && typeof e.message == "string" ? String(e.message) : String(e),
				error: e
			});
			if (!window.dispatchEvent(t)) return;
		} else if (typeof process == "object" && typeof process.emit == "function") {
			process.emit("uncaughtException", e);
			return;
		}
		console.error(e);
	};
	function oe(e) {
		var t = w.T, n = {};
		n.types = t === null ? null : t.types, w.T = n;
		try {
			var r = e(), i = w.S;
			i !== null && i(n, r), typeof r == "object" && r && typeof r.then == "function" && r.then(C, j);
		} catch (e) {
			j(e);
		} finally {
			t !== null && n.types !== null && (t.types = n.types), w.T = t;
		}
	}
	function M(e) {
		var t = w.T;
		if (t !== null) {
			var n = t.types;
			n === null ? t.types = [e] : n.indexOf(e) === -1 && n.push(e);
		} else oe(M.bind(null, e));
	}
	var se = {
		map: A,
		forEach: function(e, t, n) {
			A(e, function() {
				t.apply(this, arguments);
			}, n);
		},
		count: function(e) {
			var t = 0;
			return A(e, function() {
				t++;
			}), t;
		},
		toArray: function(e) {
			return A(e, function(e) {
				return e;
			}) || [];
		},
		only: function(e) {
			if (!D(e)) throw Error("React.Children.only expected to receive a single React element child.");
			return e;
		}
	};
	e.Activity = f, e.Children = se, e.Component = y, e.Fragment = r, e.Profiler = a, e.PureComponent = x, e.StrictMode = i, e.Suspense = l, e.ViewTransition = p, e.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = w, e.__COMPILER_RUNTIME = {
		__proto__: null,
		c: function(e) {
			return w.H.useMemoCache(e);
		}
	}, e.addTransitionType = M, e.cache = function(e) {
		return function() {
			return e.apply(null, arguments);
		};
	}, e.cacheSignal = function() {
		return null;
	}, e.cloneElement = function(e, t, n) {
		if (e == null) throw Error("The argument must be a React element, but you passed " + e + ".");
		var r = _({}, e.props), i = e.key;
		if (t != null) for (a in t.key !== void 0 && (i = "" + t.key), t) !te.call(t, a) || a === "key" || a === "__self" || a === "__source" || a === "ref" && t.ref === void 0 || (r[a] = t[a]);
		var a = arguments.length - 2;
		if (a === 1) r.children = n;
		else if (1 < a) {
			for (var o = Array(a), s = 0; s < a; s++) o[s] = arguments[s + 2];
			r.children = o;
		}
		return T(e.type, i, r);
	}, e.createContext = function(e) {
		return e = {
			$$typeof: s,
			_currentValue: e,
			_currentValue2: e,
			_threadCount: 0,
			Provider: null,
			Consumer: null
		}, e.Provider = e, e.Consumer = {
			$$typeof: o,
			_context: e
		}, e;
	}, e.createElement = function(e, t, n) {
		var r, i = {}, a = null;
		if (t != null) for (r in t.key !== void 0 && (a = "" + t.key), t) te.call(t, r) && r !== "key" && r !== "__self" && r !== "__source" && (i[r] = t[r]);
		var o = arguments.length - 2;
		if (o === 1) i.children = n;
		else if (1 < o) {
			for (var s = Array(o), c = 0; c < o; c++) s[c] = arguments[c + 2];
			i.children = s;
		}
		if (e && e.defaultProps) for (r in o = e.defaultProps, o) i[r] === void 0 && (i[r] = o[r]);
		return T(e, a, i);
	}, e.createRef = function() {
		return { current: null };
	}, e.forwardRef = function(e) {
		return {
			$$typeof: c,
			render: e
		};
	}, e.isValidElement = D, e.lazy = function(e) {
		return {
			$$typeof: d,
			_payload: {
				_status: -1,
				_result: e
			},
			_init: ae
		};
	}, e.memo = function(e, t) {
		return {
			$$typeof: u,
			type: e,
			compare: t === void 0 ? null : t
		};
	}, e.startTransition = oe, e.unstable_useCacheRefresh = function() {
		return w.H.useCacheRefresh();
	}, e.use = function(e) {
		return w.H.use(e);
	}, e.useActionState = function(e, t, n) {
		return w.H.useActionState(e, t, n);
	}, e.useCallback = function(e, t) {
		return w.H.useCallback(e, t);
	}, e.useContext = function(e) {
		return w.H.useContext(e);
	}, e.useDebugValue = function() {}, e.useDeferredValue = function(e, t) {
		return w.H.useDeferredValue(e, t);
	}, e.useEffect = function(e, t) {
		return w.H.useEffect(e, t);
	}, e.useEffectEvent = function(e) {
		return w.H.useEffectEvent(e);
	}, e.useId = function() {
		return w.H.useId();
	}, e.useImperativeHandle = function(e, t, n) {
		return w.H.useImperativeHandle(e, t, n);
	}, e.useInsertionEffect = function(e, t) {
		return w.H.useInsertionEffect(e, t);
	}, e.useLayoutEffect = function(e, t) {
		return w.H.useLayoutEffect(e, t);
	}, e.useMemo = function(e, t) {
		return w.H.useMemo(e, t);
	}, e.useOptimistic = function(e, t) {
		return w.H.useOptimistic(e, t);
	}, e.useReducer = function(e, t, n) {
		return w.H.useReducer(e, t, n);
	}, e.useRef = function(e) {
		return w.H.useRef(e);
	}, e.useState = function(e) {
		return w.H.useState(e);
	}, e.useSyncExternalStore = function(e, t, n) {
		return w.H.useSyncExternalStore(e, t, n);
	}, e.useTransition = function() {
		return w.H.useTransition();
	}, e.version = "19.3.1";
})), u = /* @__PURE__ */ o(((e, t) => {
	t.exports = l();
})), d = /* @__PURE__ */ o(((e) => {
	function t(e, t) {
		var n = e.length;
		for (e.push(t); 0 < n;) {
			var r = n - 1 >>> 1, a = e[r];
			if (0 < i(a, t)) e[r] = t, e[n] = a, n = r;
			else break;
		}
	}
	function n(e) {
		return e.length === 0 ? null : e[0];
	}
	function r(e) {
		if (e.length === 0) return null;
		var t = e[0], n = e.pop();
		if (n !== t) {
			e[0] = n;
			for (var r = 0, a = e.length, o = a >>> 1; r < o;) {
				var s = 2 * (r + 1) - 1, c = e[s], l = s + 1, u = e[l];
				if (0 > i(c, n)) l < a && 0 > i(u, c) ? (e[r] = u, e[l] = n, r = l) : (e[r] = c, e[s] = n, r = s);
				else if (l < a && 0 > i(u, n)) e[r] = u, e[l] = n, r = l;
				else break;
			}
		}
		return t;
	}
	function i(e, t) {
		var n = e.sortIndex - t.sortIndex;
		return n === 0 ? e.id - t.id : n;
	}
	if (e.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
		var a = performance;
		e.unstable_now = function() {
			return a.now();
		};
	} else {
		var o = Date, s = o.now();
		e.unstable_now = function() {
			return o.now() - s;
		};
	}
	var c = [], l = [], u = 1, d = null, f = 3, p = !1, m = !1, h = !1, g = !1, _ = typeof setTimeout == "function" ? setTimeout : null, v = typeof clearTimeout == "function" ? clearTimeout : null, y = typeof setImmediate < "u" ? setImmediate : null;
	function b(e) {
		for (var i = n(l); i !== null;) {
			if (i.callback === null) r(l);
			else if (i.startTime <= e) r(l), i.sortIndex = i.expirationTime, t(c, i);
			else break;
			i = n(l);
		}
	}
	function x(e) {
		if (h = !1, b(e), !m) {
			if (n(c) !== null) m = !0, S || (S = !0, E());
			else {
				var t = n(l);
				t !== null && ne(x, t.startTime - e);
			}
		}
	}
	var S = !1, ee = -1, C = 5, w = -1;
	function te() {
		return g ? !0 : !(e.unstable_now() - w < C);
	}
	function T() {
		if (g = !1, S) {
			var t = e.unstable_now();
			w = t;
			var i = !0;
			try {
				e: {
					m = !1, h && (h = !1, v(ee), ee = -1), p = !0;
					var a = f;
					try {
						t: {
							for (b(t), d = n(c); d !== null && !(d.expirationTime > t && te());) {
								var o = d.callback;
								if (typeof o == "function") {
									d.callback = null, f = d.priorityLevel;
									var s = o(d.expirationTime <= t);
									if (t = e.unstable_now(), typeof s == "function") {
										d.callback = s, b(t), i = !0;
										break t;
									}
									d === n(c) && r(c), b(t);
								} else r(c);
								d = n(c);
							}
							if (d !== null) i = !0;
							else {
								var u = n(l);
								u !== null && ne(x, u.startTime - t), i = !1;
							}
						}
						break e;
					} finally {
						d = null, f = a, p = !1;
					}
					i = void 0;
				}
			} finally {
				i ? E() : S = !1;
			}
		}
	}
	var E;
	if (typeof y == "function") E = function() {
		y(T);
	};
	else if (typeof MessageChannel < "u") {
		var D = new MessageChannel(), O = D.port2;
		D.port1.onmessage = T, E = function() {
			O.postMessage(null);
		};
	} else E = function() {
		_(T, 0);
	};
	function ne(t, n) {
		ee = _(function() {
			t(e.unstable_now());
		}, n);
	}
	e.unstable_IdlePriority = 5, e.unstable_ImmediatePriority = 1, e.unstable_LowPriority = 4, e.unstable_NormalPriority = 3, e.unstable_Profiling = null, e.unstable_UserBlockingPriority = 2, e.unstable_cancelCallback = function(e) {
		e.callback = null;
	}, e.unstable_forceFrameRate = function(e) {
		0 > e || 125 < e ? console.error("forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported") : C = 0 < e ? Math.floor(1e3 / e) : 5;
	}, e.unstable_getCurrentPriorityLevel = function() {
		return f;
	}, e.unstable_next = function(e) {
		switch (f) {
			case 1:
			case 2:
			case 3:
				var t = 3;
				break;
			default: t = f;
		}
		var n = f;
		f = t;
		try {
			return e();
		} finally {
			f = n;
		}
	}, e.unstable_requestPaint = function() {
		g = !0;
	}, e.unstable_runWithPriority = function(e, t) {
		switch (e) {
			case 1:
			case 2:
			case 3:
			case 4:
			case 5: break;
			default: e = 3;
		}
		var n = f;
		f = e;
		try {
			return t();
		} finally {
			f = n;
		}
	}, e.unstable_scheduleCallback = function(r, i, a) {
		var o = e.unstable_now();
		switch (typeof a == "object" && a ? (a = a.delay, a = typeof a == "number" && 0 < a ? o + a : o) : a = o, r) {
			case 1:
				var s = -1;
				break;
			case 2:
				s = 250;
				break;
			case 5:
				s = 0x3fffffff;
				break;
			case 4:
				s = 1e4;
				break;
			default: s = 5e3;
		}
		return s = a + s, r = {
			id: u++,
			callback: i,
			priorityLevel: r,
			startTime: a,
			expirationTime: s,
			sortIndex: -1
		}, a > o ? (r.sortIndex = a, t(l, r), n(c) === null && r === n(l) && (h ? (v(ee), ee = -1) : h = !0, ne(x, a - o))) : (r.sortIndex = s, t(c, r), m || p || (m = !0, S || (S = !0, E()))), r;
	}, e.unstable_shouldYield = te, e.unstable_wrapCallback = function(e) {
		var t = f;
		return function() {
			var n = f;
			f = t;
			try {
				return e.apply(this, arguments);
			} finally {
				f = n;
			}
		};
	};
})), f = /* @__PURE__ */ o(((e, t) => {
	t.exports = d();
})), p = /* @__PURE__ */ o(((e) => {
	var t = u();
	function n(e) {
		var t = "https://react.dev/errors/" + e;
		if (1 < arguments.length) {
			t += "?args[]=" + encodeURIComponent(arguments[1]);
			for (var n = 2; n < arguments.length; n++) t += "&args[]=" + encodeURIComponent(arguments[n]);
		}
		return "Minified React error #" + e + "; visit " + t + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
	}
	function r() {}
	var i = {
		d: {
			f: r,
			r: function() {
				throw Error(n(522));
			},
			D: r,
			C: r,
			L: r,
			m: r,
			X: r,
			S: r,
			M: r
		},
		p: 0,
		findDOMNode: null
	}, a = Symbol.for("react.portal"), o = Symbol.for("react.recoverable"), s = Symbol.for("react.optimistic_key");
	function c(e, t, n) {
		var r = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
		return {
			$$typeof: a,
			key: r == null ? null : r === s ? s : "" + r,
			children: e,
			containerInfo: t,
			implementation: n
		};
	}
	var l = t.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
	function d(e, t) {
		if (e === "font") return "";
		if (typeof t == "string") return t === "use-credentials" ? t : "";
	}
	e.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = i, e.browser = function(e) {
		return {
			$$typeof: o,
			_reason: e
		};
	}, e.createPortal = function(e, t) {
		var r = 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null;
		if (!t || t.nodeType !== 1 && t.nodeType !== 9 && t.nodeType !== 11) throw Error(n(299));
		return c(e, t, null, r);
	}, e.flushSync = function(e) {
		var t = l.T, n = i.p;
		try {
			if (l.T = null, i.p = 2, e) return e();
		} finally {
			l.T = t, i.p = n, i.d.f();
		}
	}, e.preconnect = function(e, t) {
		typeof e == "string" && (t ? (t = t.crossOrigin, t = typeof t == "string" ? t === "use-credentials" ? t : "" : void 0) : t = null, i.d.C(e, t));
	}, e.prefetchDNS = function(e) {
		typeof e == "string" && i.d.D(e);
	}, e.preinit = function(e, t) {
		if (typeof e == "string" && t && typeof t.as == "string") {
			var n = t.as, r = d(n, t.crossOrigin), a = typeof t.integrity == "string" ? t.integrity : void 0, o = typeof t.fetchPriority == "string" ? t.fetchPriority : void 0;
			n === "style" ? i.d.S(e, typeof t.precedence == "string" ? t.precedence : void 0, {
				crossOrigin: r,
				integrity: a,
				fetchPriority: o
			}) : n === "script" && i.d.X(e, {
				crossOrigin: r,
				integrity: a,
				fetchPriority: o,
				nonce: typeof t.nonce == "string" ? t.nonce : void 0
			});
		}
	}, e.preinitModule = function(e, t) {
		if (typeof e == "string") {
			if (typeof t == "object" && t) {
				if (t.as == null || t.as === "script") {
					var n = d(t.as, t.crossOrigin);
					i.d.M(e, {
						crossOrigin: n,
						integrity: typeof t.integrity == "string" ? t.integrity : void 0,
						nonce: typeof t.nonce == "string" ? t.nonce : void 0,
						fetchPriority: typeof t.fetchPriority == "string" ? t.fetchPriority : void 0
					});
				}
			} else t ?? i.d.M(e);
		}
	}, e.preload = function(e, t) {
		if (typeof e == "string" && typeof t == "object" && t && typeof t.as == "string") {
			var n = t.as, r = d(n, t.crossOrigin);
			i.d.L(e, n, {
				crossOrigin: r,
				integrity: typeof t.integrity == "string" ? t.integrity : void 0,
				nonce: typeof t.nonce == "string" ? t.nonce : void 0,
				type: typeof t.type == "string" ? t.type : void 0,
				fetchPriority: typeof t.fetchPriority == "string" ? t.fetchPriority : void 0,
				referrerPolicy: typeof t.referrerPolicy == "string" ? t.referrerPolicy : void 0,
				imageSrcSet: typeof t.imageSrcSet == "string" ? t.imageSrcSet : void 0,
				imageSizes: typeof t.imageSizes == "string" ? t.imageSizes : void 0,
				media: typeof t.media == "string" ? t.media : void 0
			});
		}
	}, e.preloadModule = function(e, t) {
		if (typeof e == "string") {
			if (t) {
				var n = d(t.as, t.crossOrigin);
				i.d.m(e, {
					as: typeof t.as == "string" && t.as !== "script" ? t.as : void 0,
					crossOrigin: n,
					integrity: typeof t.integrity == "string" ? t.integrity : void 0,
					nonce: typeof t.nonce == "string" ? t.nonce : void 0,
					fetchPriority: typeof t.fetchPriority == "string" ? t.fetchPriority : void 0
				});
			} else i.d.m(e);
		}
	}, e.requestFormReset = function(e) {
		i.d.r(e);
	}, e.unstable_batchedUpdates = function(e, t) {
		return e(t);
	}, e.useFormState = function(e, t, n) {
		return l.H.useFormState(e, t, n);
	}, e.useFormStatus = function() {
		return l.H.useHostTransitionStatus();
	}, e.version = "19.3.1";
})), m = /* @__PURE__ */ o(((e, t) => {
	function n() {
		if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u" && typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE == "function") try {
			__REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(n);
		} catch (e) {
			console.error(e);
		}
	}
	n(), t.exports = p();
})), h = /* @__PURE__ */ o(((e) => {
	var t = f(), n = u(), r = m();
	function i(e) {
		var t = "https://react.dev/errors/" + e;
		if (1 < arguments.length) {
			t += "?args[]=" + encodeURIComponent(arguments[1]);
			for (var n = 2; n < arguments.length; n++) t += "&args[]=" + encodeURIComponent(arguments[n]);
		}
		return "Minified React error #" + e + "; visit " + t + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
	}
	function a(e) {
		return !(!e || e.nodeType !== 1 && e.nodeType !== 9 && e.nodeType !== 11);
	}
	function o(e) {
		for (var t = e, n = t; n && !n.alternate;) t = n, t.flags & 4098 && (e = t.return), n = t.return;
		for (; t.return;) t = t.return;
		return t.tag === 3 ? e : null;
	}
	function s(e) {
		if (e.tag === 13) {
			var t = e.memoizedState;
			if (t === null && (e = e.alternate, e !== null && (t = e.memoizedState)), t !== null) return t.dehydrated;
		}
		return null;
	}
	function c(e) {
		if (e.tag === 31) {
			var t = e.memoizedState;
			if (t === null && (e = e.alternate, e !== null && (t = e.memoizedState)), t !== null) return t.dehydrated;
		}
		return null;
	}
	function l(e) {
		if (o(e) !== e) throw Error(i(188));
	}
	function d(e) {
		var t = e.alternate;
		if (!t) {
			if (t = o(e), t === null) throw Error(i(188));
			return t === e ? e : null;
		}
		for (var n = e, r = t;;) {
			var a = n.return;
			if (a === null) break;
			var s = a.alternate;
			if (s === null) {
				if (r = a.return, r !== null) {
					n = r;
					continue;
				}
				break;
			}
			if (a.child === s.child) {
				for (s = a.child; s;) {
					if (s === n) return l(a), e;
					if (s === r) return l(a), t;
					s = s.sibling;
				}
				throw Error(i(188));
			}
			if (n.return !== r.return) n = a, r = s;
			else {
				for (var c = !1, u = a.child; u;) {
					if (u === n) {
						c = !0, n = a, r = s;
						break;
					}
					if (u === r) {
						c = !0, r = a, n = s;
						break;
					}
					u = u.sibling;
				}
				if (!c) {
					for (u = s.child; u;) {
						if (u === n) {
							c = !0, n = s, r = a;
							break;
						}
						if (u === r) {
							c = !0, r = s, n = a;
							break;
						}
						u = u.sibling;
					}
					if (!c) throw Error(i(189));
				}
			}
			if (n.alternate !== r) throw Error(i(190));
		}
		if (n.tag !== 3) throw Error(i(188));
		return n.stateNode.current === n ? e : t;
	}
	function p(e) {
		var t = e.tag;
		if (t === 5 || t === 26 || t === 27 || t === 6) return e;
		for (e = e.child; e !== null;) {
			if (t = p(e), t !== null) return t;
			e = e.sibling;
		}
		return null;
	}
	function h(e, t, n, r, i, a) {
		for (; e !== null;) {
			if ((e.tag === 5 || e.tag === 27 || e.tag === 6) && n(e, r, i, a) || (e.tag !== 22 || e.memoizedState === null) && (t || e.tag !== 5 && e.tag !== 27) && h(e.child, t, n, r, i, a)) return !0;
			e = e.sibling;
		}
		return !1;
	}
	function g(e) {
		for (e = e.return; e !== null;) {
			if (e.tag === 3 || e.tag === 5 || e.tag === 27) return e;
			e = e.return;
		}
		return null;
	}
	function _(e) {
		var t = !1;
		for (e = e.return; e !== null && (e.tag === 4 && (t = !0), e.tag !== 3 && e.tag !== 5 && e.tag !== 27);) e = e.return;
		return t;
	}
	function v(e) {
		var t = [null, null], n = g(e);
		return n === null || y(t, e, n.child, { foundSelf: !1 }), t;
	}
	function y(e, t, n, r) {
		for (; n !== null;) {
			if (n === t) r.foundSelf = !0;
			else if (n.tag === 5 || n.tag === 27 || n.tag === 6) {
				if (r.foundSelf) return e[1] = n, !0;
				e[0] = n;
			} else if ((n.tag !== 22 || n.memoizedState === null) && y(e, t, n.child, r)) return !0;
			n = n.sibling;
		}
		return !1;
	}
	function b(e) {
		switch (e.tag) {
			case 5:
			case 27:
			case 6: return e.stateNode;
			case 3: return e.stateNode.containerInfo;
			default: throw Error(i(559));
		}
	}
	var x = null, S = null;
	function ee(e, t, n) {
		return e === n || e === t && (x = e, !0);
	}
	function C(e, t, n) {
		return e === n ? (S = e, !1) : e === t && (S !== null && (x = e), !0);
	}
	function w(e) {
		if (e === null) return null;
		do
			e = e === null ? null : e.return;
		while (e && e.tag !== 5 && e.tag !== 27 && e.tag !== 3);
		return e || null;
	}
	function te(e, t, n) {
		for (var r = 0, i = e; i; i = n(i)) r++;
		i = 0;
		for (var a = t; a; a = n(a)) i++;
		for (; 0 < r - i;) e = n(e), r--;
		for (; 0 < i - r;) t = n(t), i--;
		for (; r--;) {
			if (e === t || t !== null && e === t.alternate) return e;
			e = n(e), t = n(t);
		}
		return null;
	}
	var T = Object.assign, E = Symbol.for("react.element"), D = Symbol.for("react.transitional.element"), O = Symbol.for("react.portal"), ne = Symbol.for("react.fragment"), re = Symbol.for("react.strict_mode"), ie = Symbol.for("react.profiler"), k = Symbol.for("react.consumer"), A = Symbol.for("react.context"), ae = Symbol.for("react.forward_ref"), j = Symbol.for("react.suspense"), oe = Symbol.for("react.suspense_list"), M = Symbol.for("react.memo"), se = Symbol.for("react.lazy"), ce = Symbol.for("react.activity"), le = Symbol.for("react.legacy_hidden"), ue = Symbol.for("react.memo_cache_sentinel"), de = Symbol.for("react.view_transition"), fe = Symbol.for("react.recoverable"), N = Symbol.iterator;
	function pe(e) {
		return typeof e != "object" || !e ? null : (e = N && e[N] || e["@@iterator"], typeof e == "function" ? e : null);
	}
	var me = Symbol.for("react.client.reference");
	function he(e) {
		if (e == null) return null;
		if (typeof e == "function") return e.$$typeof === me ? null : e.displayName || e.name || null;
		if (typeof e == "string") return e;
		switch (e) {
			case ne: return "Fragment";
			case ie: return "Profiler";
			case re: return "StrictMode";
			case j: return "Suspense";
			case oe: return "SuspenseList";
			case ce: return "Activity";
			case de: return "ViewTransition";
		}
		if (typeof e == "object") switch (e.$$typeof) {
			case O: return "Portal";
			case A: return e.displayName || "Context";
			case k: return (e._context.displayName || "Context") + ".Consumer";
			case ae:
				var t = e.render;
				return e = e.displayName, e ||= (e = t.displayName || t.name || "", e === "" ? "ForwardRef" : "ForwardRef(" + e + ")"), e;
			case M: return t = e.displayName || null, t === null ? he(e.type) || "Memo" : t;
			case se:
				t = e._payload, e = e._init;
				try {
					return he(e(t));
				} catch {}
		}
		return null;
	}
	var ge = Array.isArray, P = n.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, F = r.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, _e = {
		pending: !1,
		data: null,
		method: null,
		action: null
	}, ve = [], ye = -1;
	function be(e) {
		return { current: e };
	}
	function xe(e) {
		0 > ye || (e.current = ve[ye], ve[ye] = null, ye--);
	}
	function I(e, t) {
		ye++, ve[ye] = e.current, e.current = t;
	}
	var Se = be(null), Ce = be(null), we = be(null), Te = be(null);
	function Ee(e, t) {
		switch (I(we, t), I(Ce, e), I(Se, null), t.nodeType) {
			case 9:
			case 11:
				e = (e = t.documentElement) && (e = e.namespaceURI) ? up(e) : 0;
				break;
			default: if (e = t.tagName, t = t.namespaceURI) t = up(t), e = dp(t, e);
			else switch (e) {
				case "svg":
					e = 1;
					break;
				case "math":
					e = 2;
					break;
				default: e = 0;
			}
		}
		xe(Se), I(Se, e);
	}
	function De() {
		xe(Se), xe(Ce), xe(we);
	}
	function Oe(e) {
		var t = e.memoizedState;
		t !== null && (sh._currentValue = t.memoizedState, I(Te, e)), t = Se.current;
		var n = dp(t, e.type);
		t !== n && (I(Ce, e), I(Se, n));
	}
	function ke(e) {
		Ce.current === e && (xe(Se), xe(Ce)), Te.current === e && (xe(Te), sh._currentValue = _e);
	}
	var Ae, je;
	function Me(e) {
		if (Ae === void 0) try {
			throw Error();
		} catch (e) {
			var t = e.stack.trim().match(/\n( *(at )?)/);
			Ae = t && t[1] || "", je = -1 < e.stack.indexOf("\n    at") ? " (<anonymous>)" : -1 < e.stack.indexOf("@") ? "@unknown:0:0" : "";
		}
		return "\n" + Ae + e + je;
	}
	var Ne = !1;
	function Pe(e, t) {
		if (!e || Ne) return "";
		Ne = !0;
		var n = Error.prepareStackTrace;
		Error.prepareStackTrace = void 0;
		try {
			var r = { DetermineComponentFrameRoot: function() {
				try {
					if (t) {
						var n = function() {
							throw Error();
						};
						if (Object.defineProperty(n.prototype, "props", { set: function() {
							throw Error();
						} }), typeof Reflect == "object" && Reflect.construct) {
							try {
								Reflect.construct(n, []);
							} catch (e) {
								var r = e;
							}
							Reflect.construct(e, [], n);
						} else {
							try {
								n.call();
							} catch (e) {
								r = e;
							}
							n = !1;
							try {
								var i = Object.getOwnPropertyDescriptor(e.prototype, "props");
								Object.defineProperty(e.prototype, "props", {
									configurable: !0,
									set: function() {
										throw Error();
									}
								}), n = !0, new e();
							} finally {
								n && (i === void 0 ? delete e.prototype.props : Object.defineProperty(e.prototype, "props", i));
							}
						}
					} else {
						try {
							throw Error();
						} catch (e) {
							r = e;
						}
						(n = e()) && typeof n.catch == "function" && n.catch(function() {});
					}
				} catch (e) {
					if (e && r && typeof e.stack == "string") return [e.stack, r.stack];
				}
				return [null, null];
			} };
			r.DetermineComponentFrameRoot.displayName = "DetermineComponentFrameRoot";
			var i = Object.getOwnPropertyDescriptor(r.DetermineComponentFrameRoot, "name");
			i && i.configurable && Object.defineProperty(r.DetermineComponentFrameRoot, "name", { value: "DetermineComponentFrameRoot" });
			var a = r.DetermineComponentFrameRoot(), o = a[0], s = a[1];
			if (o && s) {
				var c = o.split("\n"), l = s.split("\n");
				for (i = r = 0; r < c.length && !c[r].includes("DetermineComponentFrameRoot");) r++;
				for (; i < l.length && !l[i].includes("DetermineComponentFrameRoot");) i++;
				if (r === c.length || i === l.length) for (r = c.length - 1, i = l.length - 1; 1 <= r && 0 <= i && c[r] !== l[i];) i--;
				for (; 1 <= r && 0 <= i; r--, i--) if (c[r] !== l[i]) {
					if (r !== 1 || i !== 1) do
						if (r--, i--, 0 > i || c[r] !== l[i]) {
							var u = "\n" + c[r].replace(" at new ", " at ");
							return e.displayName && u.includes("<anonymous>") && (u = u.replace("<anonymous>", e.displayName)), u;
						}
					while (1 <= r && 0 <= i);
					break;
				}
			}
		} finally {
			Ne = !1, Error.prepareStackTrace = n;
		}
		return (n = e ? e.displayName || e.name : "") ? Me(n) : "";
	}
	function Fe(e, t) {
		switch (e.tag) {
			case 26:
			case 27:
			case 5: return Me(e.type);
			case 16: return Me("Lazy");
			case 13: return e.child !== t && t !== null ? Me("Suspense Fallback") : Me("Suspense");
			case 19: return Me("SuspenseList");
			case 0:
			case 15: return Pe(e.type, !1);
			case 11: return Pe(e.type.render, !1);
			case 1: return Pe(e.type, !0);
			case 31: return Me("Activity");
			case 30: return Me("ViewTransition");
			default: return "";
		}
	}
	function Ie(e) {
		try {
			var t = "", n = null;
			do
				t += Fe(e, n), n = e, e = e.return;
			while (e);
			return t;
		} catch (e) {
			return "\nError generating stack: " + e.message + "\n" + e.stack;
		}
	}
	var Le = Object.prototype.hasOwnProperty, Re = t.unstable_scheduleCallback, ze = t.unstable_cancelCallback, Be = t.unstable_shouldYield, Ve = t.unstable_requestPaint, He = t.unstable_now, Ue = t.unstable_getCurrentPriorityLevel, We = t.unstable_ImmediatePriority, Ge = t.unstable_UserBlockingPriority, Ke = t.unstable_NormalPriority, qe = t.unstable_LowPriority, Je = t.unstable_IdlePriority, Ye = t.log, Xe = t.unstable_setDisableYieldValue, Ze = null, Qe = null;
	function $e(e) {
		if (typeof Ye == "function" && Xe(e), Qe && typeof Qe.setStrictMode == "function") try {
			Qe.setStrictMode(Ze, e);
		} catch {}
	}
	var et = Math.clz32 ? Math.clz32 : rt, tt = Math.log, nt = Math.LN2;
	function rt(e) {
		return e >>>= 0, e === 0 ? 32 : 31 - (tt(e) / nt | 0) | 0;
	}
	var it = 256, at = 262144, ot = 4194304;
	function st(e) {
		var t = e & 42;
		if (t !== 0) return t;
		switch (e & -e) {
			case 1: return 1;
			case 2: return 2;
			case 4: return 4;
			case 8: return 8;
			case 16: return 16;
			case 32: return 32;
			case 64: return 64;
			case 128: return 128;
			case 256:
			case 512:
			case 1024:
			case 2048:
			case 4096:
			case 8192:
			case 16384:
			case 32768:
			case 65536:
			case 131072: return e & -e;
			case 262144:
			case 524288:
			case 1048576:
			case 2097152: return e & 3932160;
			case 4194304:
			case 8388608:
			case 16777216:
			case 33554432: return e & 62914560;
			case 67108864: return 67108864;
			case 0x8000000: return 0x8000000;
			case 268435456: return 268435456;
			case 536870912: return 536870912;
			case 0x40000000: return 0;
			default: return e;
		}
	}
	function ct(e, t, n) {
		var r = e.pendingLanes;
		if (r === 0) return 0;
		var i = 0, a = e.suspendedLanes, o = e.pingedLanes;
		e = e.warmLanes;
		var s = r & 0x7ffffff;
		return s === 0 ? (s = r & ~a, s === 0 ? o === 0 ? n || (n = r & ~e, n !== 0 && (i = st(n))) : i = st(o) : i = st(s)) : (r = s & ~a, r === 0 ? (o &= s, o === 0 ? n || (n = s & ~e, n !== 0 && (i = st(n))) : i = st(o)) : i = st(r)), i === 0 ? 0 : t !== 0 && t !== i && (t & a) === 0 && (a = i & -i, n = t & -t, a >= n || a === 32 && n & 4194048) ? t : i;
	}
	function lt(e, t) {
		return (e.pendingLanes & ~(e.suspendedLanes & ~e.pingedLanes) & t) === 0;
	}
	function ut(e, t) {
		t & 8 && (t |= t & 32);
		var n = e.entangledLanes;
		if (n !== 0) for (e = e.entanglements, n &= t; 0 < n;) {
			var r = 31 - et(n), i = 1 << r;
			t |= e[r], n &= ~i;
		}
		return t;
	}
	function dt(e, t) {
		switch (e) {
			case 1:
			case 2:
			case 4:
			case 8:
			case 64: return t + 250;
			case 16:
			case 32:
			case 128:
			case 256:
			case 512:
			case 1024:
			case 2048:
			case 4096:
			case 8192:
			case 16384:
			case 32768:
			case 65536:
			case 131072:
			case 262144:
			case 524288:
			case 1048576:
			case 2097152: return t + 5e3;
			default: return -1;
		}
	}
	function ft() {
		var e = ot;
		return ot <<= 1, !(ot & 62914560) && (ot = 4194304), e;
	}
	function pt(e) {
		for (var t = [], n = 0; 31 > n; n++) t.push(e);
		return t;
	}
	function mt(e, t) {
		e.pendingLanes |= t, t !== 268435456 && (e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0);
	}
	function ht(e, t, n, r, i, a) {
		var o = e.pendingLanes;
		e.pendingLanes = n, e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0, e.expiredLanes &= n, e.entangledLanes &= n, e.errorRecoveryDisabledLanes &= n, e.shellSuspendCounter = 0;
		var s = e.entanglements, c = e.expirationTimes, l = e.hiddenUpdates;
		for (n = o & ~n; 0 < n;) {
			var u = 31 - et(n), d = 1 << u;
			s[u] = 0, c[u] = -1;
			var f = l[u];
			if (f !== null) for (l[u] = null, u = 0; u < f.length; u++) {
				var p = f[u];
				p !== null && (p.lane &= -536870913);
			}
			n &= ~d;
		}
		r !== 0 && gt(e, r, 0), a !== 0 && i === 0 && e.tag !== 0 && (e.suspendedLanes |= a & ~(o & ~t));
	}
	function gt(e, t, n) {
		e.pendingLanes |= t, e.suspendedLanes &= ~t;
		var r = 31 - et(t);
		e.entangledLanes |= t, e.entanglements[r] = e.entanglements[r] | 0x40000000 | n & 261930;
	}
	function _t(e, t) {
		var n = e.entangledLanes |= t;
		for (e = e.entanglements; n;) {
			var r = 31 - et(n), i = 1 << r;
			i & t | e[r] & t && (e[r] |= t), n &= ~i;
		}
	}
	function vt(e, t) {
		var n = t & -t;
		return n = n & 42 ? 1 : yt(n), (n & (e.suspendedLanes | t)) === 0 ? n : 0;
	}
	function yt(e) {
		switch (e) {
			case 2:
				e = 1;
				break;
			case 8:
				e = 4;
				break;
			case 32:
				e = 16;
				break;
			case 256:
			case 512:
			case 1024:
			case 2048:
			case 4096:
			case 8192:
			case 16384:
			case 32768:
			case 65536:
			case 131072:
			case 262144:
			case 524288:
			case 1048576:
			case 2097152:
			case 4194304:
			case 8388608:
			case 16777216:
			case 33554432:
				e = 128;
				break;
			case 268435456:
				e = 0x8000000;
				break;
			default: e = 0;
		}
		return e;
	}
	function bt(e) {
		return e &= -e, 2 < e ? 8 < e ? e & 0x7ffffff ? 32 : 268435456 : 8 : 2;
	}
	function xt() {
		var e = F.p;
		return e === 0 ? (e = window.event, e === void 0 ? 32 : Ch(e.type)) : e;
	}
	function St(e, t) {
		var n = F.p;
		try {
			return F.p = e, t();
		} finally {
			F.p = n;
		}
	}
	var Ct = Math.random().toString(36).slice(2), wt = "__reactFiber$" + Ct, Tt = "__reactProps$" + Ct, Et = "__reactContainer$" + Ct, Dt = "__reactEvents$" + Ct, Ot = "__reactListeners$" + Ct, kt = "__reactHandles$" + Ct, At = "__reactResources$" + Ct, jt = "__reactMarker$" + Ct, Mt = "__reactLoad$" + Ct;
	function Nt(e) {
		delete e[wt], delete e[Tt], delete e[Ot], delete e[kt];
	}
	function Pt(e) {
		var t;
		if (t = e[wt]) return t;
		for (var n = e.parentNode; n;) {
			if (t = n[Et] || n[wt]) {
				if (n = t.alternate, t.child !== null || n !== null && n.child !== null) for (e = fm(e); e !== null;) {
					if (n = e[wt]) return n;
					e = fm(e);
				}
				return t;
			}
			e = n, n = e.parentNode;
		}
		return null;
	}
	function Ft(e) {
		if (e = e[wt] || e[Et]) {
			var t = e.tag;
			if (t === 5 || t === 6 || t === 13 || t === 31 || t === 26 || t === 27 || t === 3) return e;
		}
		return null;
	}
	function It(e) {
		var t = e.tag;
		if (t === 5 || t === 26 || t === 27 || t === 6) return e.stateNode;
		throw Error(i(33));
	}
	function Lt(e) {
		var t = e[At];
		return t ||= e[At] = {
			hoistableStyles: /* @__PURE__ */ new Map(),
			hoistableScripts: /* @__PURE__ */ new Map()
		}, t;
	}
	function Rt(e) {
		e[jt] = !0;
	}
	function zt(e) {
		e[Mt] = void 0;
	}
	var Bt = /* @__PURE__ */ new Set(), Vt = {};
	function Ht(e, t) {
		Ut(e, t), Ut(e + "Capture", t);
	}
	function Ut(e, t) {
		for (Vt[e] = t, e = 0; e < t.length; e++) Bt.add(t[e]);
	}
	var Wt = RegExp("^[:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD][:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$"), Gt = {}, Kt = {};
	function qt(e) {
		return Le.call(Kt, e) ? !0 : Le.call(Gt, e) ? !1 : Wt.test(e) ? Kt[e] = !0 : (Gt[e] = !0, !1);
	}
	var L = !1;
	function Jt() {
		var e = L;
		return L = !1, e;
	}
	function Yt(e, t, n) {
		if (qt(t)) {
			if (n === null) e.removeAttribute(t);
			else {
				switch (typeof n) {
					case "undefined":
					case "function":
					case "symbol":
						e.removeAttribute(t);
						return;
					case "boolean":
						var r = t.toLowerCase().slice(0, 5);
						if (r !== "data-" && r !== "aria-") {
							e.removeAttribute(t);
							return;
						}
				}
				e.setAttribute(t, n);
			}
		}
	}
	function Xt(e, t, n) {
		if (n === null) e.removeAttribute(t);
		else {
			switch (typeof n) {
				case "undefined":
				case "function":
				case "symbol":
				case "boolean":
					e.removeAttribute(t);
					return;
			}
			e.setAttribute(t, n);
		}
	}
	function Zt(e, t, n, r) {
		if (r === null) e.removeAttribute(n);
		else {
			switch (typeof r) {
				case "undefined":
				case "function":
				case "symbol":
				case "boolean":
					e.removeAttribute(n);
					return;
			}
			e.setAttributeNS(t, n, r);
		}
	}
	function Qt(e) {
		switch (typeof e) {
			case "bigint":
			case "boolean":
			case "number":
			case "string":
			case "undefined":
			case "object": return e;
			default: return "";
		}
	}
	function $t(e) {
		var t = e.type;
		return (e = e.nodeName) && e.toLowerCase() === "input" && (t === "checkbox" || t === "radio");
	}
	function en(e, t, n) {
		var r = Object.getOwnPropertyDescriptor(e.constructor.prototype, t);
		if (!e.hasOwnProperty(t) && r !== void 0 && typeof r.get == "function" && typeof r.set == "function") {
			var i = r.get, a = r.set;
			return Object.defineProperty(e, t, {
				configurable: !0,
				get: function() {
					return i.call(this);
				},
				set: function(e) {
					n = "" + e, a.call(this, e);
				}
			}), Object.defineProperty(e, t, { enumerable: r.enumerable }), {
				getValue: function() {
					return n;
				},
				setValue: function(e) {
					n = "" + e;
				},
				stopTracking: function() {
					e._valueTracker = null, delete e[t];
				}
			};
		}
	}
	function tn(e) {
		if (!e._valueTracker) {
			var t = $t(e) ? "checked" : "value";
			e._valueTracker = en(e, t, "" + e[t]);
		}
	}
	function nn(e) {
		if (!e) return !1;
		var t = e._valueTracker;
		if (!t) return !0;
		var n = t.getValue(), r = "";
		return e && (r = $t(e) ? e.checked ? "true" : "false" : e.value), e = r, e !== n && (t.setValue(e), !0);
	}
	var rn = /[\n"\\]/g;
	function an(e) {
		return e.replace(rn, function(e) {
			return "\\" + e.charCodeAt(0).toString(16) + " ";
		});
	}
	function on(e, t, n, r, i, a, o, s) {
		e.name = "", o != null && typeof o != "function" && typeof o != "symbol" && typeof o != "boolean" ? e.type = o : e.removeAttribute("type"), t == null ? o !== "submit" && o !== "reset" || e.removeAttribute("value") : o === "number" ? (t === 0 && e.value === "" || e.value != t) && (e.value = "" + Qt(t)) : e.value !== "" + Qt(t) && (e.value = "" + Qt(t)), t == null ? n == null ? r != null && e.removeAttribute("value") : cn(e, Qt(n)) : o === "number" && e.value == t ? cn(e, Qt(e.value)) : cn(e, Qt(t)), i == null && a != null && (e.defaultChecked = !!a), i != null && (e.checked = i && typeof i != "function" && typeof i != "symbol"), s != null && typeof s != "function" && typeof s != "symbol" && typeof s != "boolean" ? e.name = "" + Qt(s) : e.removeAttribute("name");
	}
	function sn(e, t, n, r, i, a, o, s) {
		if (a != null && typeof a != "function" && typeof a != "symbol" && typeof a != "boolean" && (e.type = a), t != null || n != null) {
			if (!(a !== "submit" && a !== "reset" || t != null)) {
				tn(e);
				return;
			}
			n = n == null ? "" : "" + Qt(n), t = t == null ? n : "" + Qt(t), s || t === e.value || (e.value = t), e.defaultValue = t;
		}
		r ??= i, r = typeof r != "function" && typeof r != "symbol" && !!r, e.checked = s ? e.checked : !!r, e.defaultChecked = !!r, o != null && typeof o != "function" && typeof o != "symbol" && typeof o != "boolean" && (e.name = o), tn(e);
	}
	function cn(e, t) {
		e.defaultValue !== "" + t && (e.defaultValue = "" + t);
	}
	function ln(e, t, n, r) {
		if (e = e.options, t) {
			t = {};
			for (var i = 0; i < n.length; i++) t["$" + n[i]] = !0;
			for (n = 0; n < e.length; n++) i = t.hasOwnProperty("$" + e[n].value), e[n].selected !== i && (e[n].selected = i), i && r && (e[n].defaultSelected = !0);
		} else {
			for (n = "" + Qt(n), t = null, i = 0; i < e.length; i++) {
				if (e[i].value === n) {
					e[i].selected = !0, r && (e[i].defaultSelected = !0);
					return;
				}
				t !== null || e[i].disabled || (t = e[i]);
			}
			t !== null && (t.selected = !0);
		}
	}
	function un(e, t, n) {
		t != null && (t = "" + Qt(t), t !== e.value && (e.value = t), n == null) ? e.defaultValue !== t && (e.defaultValue = t) : e.defaultValue = n == null ? "" : "" + Qt(n);
	}
	function R(e, t, n, r) {
		if (t == null) {
			if (r != null) {
				if (n != null) throw Error(i(92));
				if (ge(r)) {
					if (1 < r.length) throw Error(i(93));
					r = r[0];
				}
				n = r;
			}
			n ??= "", t = n;
		}
		n = Qt(t), e.defaultValue = n, r = e.textContent, r === n && r !== "" && r !== null && (e.value = r), tn(e);
	}
	function dn(e, t) {
		if (t) {
			var n = e.firstChild;
			if (n && n === e.lastChild && n.nodeType === 3) {
				n.nodeValue = t;
				return;
			}
		}
		e.textContent = t;
	}
	var fn = new Set("animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp msAnimationIterationCount msFlex msZoom msFlexGrow msFlexNegative msFlexOrder msFlexPositive msFlexShrink msGridColumn msGridColumnSpan msGridRow msGridRowSpan WebkitAnimationIterationCount WebkitBoxFlex WebKitBoxFlexGroup WebkitBoxOrdinalGroup WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexGrow WebkitFlexPositive WebkitFlexShrink WebkitLineClamp".split(" "));
	function pn(e, t, n) {
		var r = t.indexOf("--") === 0;
		n == null || typeof n == "boolean" || n === "" ? r ? e.setProperty(t, "") : t === "float" ? e.cssFloat = "" : e[t] = "" : r ? e.setProperty(t, n) : typeof n != "number" || n === 0 || fn.has(t) ? t === "float" ? e.cssFloat = n : e[t] = ("" + n).trim() : e[t] = n + "px";
	}
	function mn(e, t, n) {
		if (t != null && typeof t != "object") throw Error(i(62));
		if (e = e.style, n != null) {
			for (var r in n) !n.hasOwnProperty(r) || t != null && t.hasOwnProperty(r) || (r.indexOf("--") === 0 ? e.setProperty(r, "") : r === "float" ? e.cssFloat = "" : e[r] = "", L = !0);
			for (var a in t) r = t[a], t.hasOwnProperty(a) && n[a] !== r && (pn(e, a, r), L = !0);
		} else for (var o in t) t.hasOwnProperty(o) && pn(e, o, t[o]);
	}
	function hn(e) {
		if (e.indexOf("-") === -1) return !1;
		switch (e) {
			case "annotation-xml":
			case "color-profile":
			case "font-face":
			case "font-face-src":
			case "font-face-uri":
			case "font-face-format":
			case "font-face-name":
			case "missing-glyph": return !1;
			default: return !0;
		}
	}
	var gn = /* @__PURE__ */ new Map([
		["acceptCharset", "accept-charset"],
		["htmlFor", "for"],
		["httpEquiv", "http-equiv"],
		["crossOrigin", "crossorigin"],
		["accentHeight", "accent-height"],
		["alignmentBaseline", "alignment-baseline"],
		["arabicForm", "arabic-form"],
		["baselineShift", "baseline-shift"],
		["capHeight", "cap-height"],
		["clipPath", "clip-path"],
		["clipRule", "clip-rule"],
		["colorInterpolation", "color-interpolation"],
		["colorInterpolationFilters", "color-interpolation-filters"],
		["colorProfile", "color-profile"],
		["colorRendering", "color-rendering"],
		["dominantBaseline", "dominant-baseline"],
		["enableBackground", "enable-background"],
		["fillOpacity", "fill-opacity"],
		["fillRule", "fill-rule"],
		["floodColor", "flood-color"],
		["floodOpacity", "flood-opacity"],
		["fontFamily", "font-family"],
		["fontSize", "font-size"],
		["fontSizeAdjust", "font-size-adjust"],
		["fontStretch", "font-stretch"],
		["fontStyle", "font-style"],
		["fontVariant", "font-variant"],
		["fontWeight", "font-weight"],
		["glyphName", "glyph-name"],
		["glyphOrientationHorizontal", "glyph-orientation-horizontal"],
		["glyphOrientationVertical", "glyph-orientation-vertical"],
		["horizAdvX", "horiz-adv-x"],
		["horizOriginX", "horiz-origin-x"],
		["imageRendering", "image-rendering"],
		["letterSpacing", "letter-spacing"],
		["lightingColor", "lighting-color"],
		["markerEnd", "marker-end"],
		["markerMid", "marker-mid"],
		["markerStart", "marker-start"],
		["maskType", "mask-type"],
		["overlinePosition", "overline-position"],
		["overlineThickness", "overline-thickness"],
		["paintOrder", "paint-order"],
		["panose-1", "panose-1"],
		["pointerEvents", "pointer-events"],
		["renderingIntent", "rendering-intent"],
		["shapeRendering", "shape-rendering"],
		["stopColor", "stop-color"],
		["stopOpacity", "stop-opacity"],
		["strikethroughPosition", "strikethrough-position"],
		["strikethroughThickness", "strikethrough-thickness"],
		["strokeDasharray", "stroke-dasharray"],
		["strokeDashoffset", "stroke-dashoffset"],
		["strokeLinecap", "stroke-linecap"],
		["strokeLinejoin", "stroke-linejoin"],
		["strokeMiterlimit", "stroke-miterlimit"],
		["strokeOpacity", "stroke-opacity"],
		["strokeWidth", "stroke-width"],
		["textAnchor", "text-anchor"],
		["textDecoration", "text-decoration"],
		["textRendering", "text-rendering"],
		["transformOrigin", "transform-origin"],
		["underlinePosition", "underline-position"],
		["underlineThickness", "underline-thickness"],
		["unicodeBidi", "unicode-bidi"],
		["unicodeRange", "unicode-range"],
		["unitsPerEm", "units-per-em"],
		["vAlphabetic", "v-alphabetic"],
		["vHanging", "v-hanging"],
		["vIdeographic", "v-ideographic"],
		["vMathematical", "v-mathematical"],
		["vectorEffect", "vector-effect"],
		["vertAdvY", "vert-adv-y"],
		["vertOriginX", "vert-origin-x"],
		["vertOriginY", "vert-origin-y"],
		["wordSpacing", "word-spacing"],
		["writingMode", "writing-mode"],
		["xmlnsXlink", "xmlns:xlink"],
		["xHeight", "x-height"]
	]), _n = /^[\u0000-\u001F ]*j[\r\n\t]*a[\r\n\t]*v[\r\n\t]*a[\r\n\t]*s[\r\n\t]*c[\r\n\t]*r[\r\n\t]*i[\r\n\t]*p[\r\n\t]*t[\r\n\t]*:/i;
	function vn(e) {
		return _n.test("" + e) ? "javascript:throw new Error('React has blocked a javascript: URL as a security precaution.')" : e;
	}
	function yn() {}
	var bn = null;
	function xn(e) {
		return e = e.target || e.srcElement || window, e.correspondingUseElement && (e = e.correspondingUseElement), e.nodeType === 3 ? e.parentNode : e;
	}
	var Sn = null, Cn = null;
	function wn(e) {
		var t = Ft(e);
		if (t && (e = t.stateNode)) {
			var n = e[Tt] || null;
			switch (e = t.stateNode, t.type) {
				case "input":
					if (on(e, n.value, n.defaultValue, n.defaultValue, n.checked, n.defaultChecked, n.type, n.name), t = n.name, n.type === "radio" && t != null) {
						for (n = e; n.parentNode;) n = n.parentNode;
						for (n = n.querySelectorAll("input[name=\"" + an("" + t) + "\"][type=\"radio\"]"), t = 0; t < n.length; t++) {
							var r = n[t];
							if (r !== e && r.form === e.form) {
								var a = r[Tt] || null;
								if (!a) throw Error(i(90));
								on(r, a.value, a.defaultValue, a.defaultValue, a.checked, a.defaultChecked, a.type, a.name);
							}
						}
						for (t = 0; t < n.length; t++) r = n[t], r.form === e.form && nn(r);
					}
					break;
				case "textarea":
					un(e, n.value, n.defaultValue);
					break;
				case "select": t = n.value, t != null && ln(e, !!n.multiple, t, !1);
			}
		}
	}
	var Tn = !1;
	function En(e, t, n) {
		if (Tn) return e(t, n);
		Tn = !0;
		try {
			return e(t);
		} finally {
			if (Tn = !1, (Sn !== null || Cn !== null) && (zd(), Sn && (t = Sn, e = Cn, Cn = Sn = null, wn(t), e))) for (t = 0; t < e.length; t++) wn(e[t]);
		}
	}
	function Dn(e, t) {
		var n = e.stateNode;
		if (n === null) return null;
		var r = n[Tt] || null;
		if (r === null) return null;
		switch (n = r[t], t) {
			case "onClick":
			case "onClickCapture":
			case "onDoubleClick":
			case "onDoubleClickCapture":
			case "onMouseDown":
			case "onMouseDownCapture":
			case "onMouseMove":
			case "onMouseMoveCapture":
			case "onMouseUp":
			case "onMouseUpCapture":
			case "onMouseEnter":
				(r = !r.disabled) || (e = e.type, r = e !== "button" && e !== "input" && e !== "select" && e !== "textarea"), e = !r;
				break;
			default: e = !1;
		}
		if (e) return null;
		if (n && typeof n != "function") throw Error(i(231, t, typeof n));
		return n;
	}
	var On = typeof window < "u" && window.document !== void 0 && window.document.createElement !== void 0, kn = !1;
	if (On) try {
		var An = {};
		Object.defineProperty(An, "passive", { get: function() {
			kn = !0;
		} }), window.addEventListener("test", An, An), window.removeEventListener("test", An, An);
	} catch {
		kn = !1;
	}
	var jn = null, Mn = null, Nn = null;
	function Pn() {
		if (Nn) return Nn;
		var e, t = Mn, n = t.length, r, i = "value" in jn ? jn.value : jn.textContent, a = i.length;
		for (e = 0; e < n && t[e] === i[e]; e++);
		var o = n - e;
		for (r = 1; r <= o && t[n - r] === i[a - r]; r++);
		return Nn = i.slice(e, 1 < r ? 1 - r : void 0);
	}
	function Fn(e) {
		var t = e.keyCode;
		return "charCode" in e ? (e = e.charCode, e === 0 && t === 13 && (e = 13)) : e = t, e === 10 && (e = 13), 32 <= e || e === 13 ? e : 0;
	}
	function In() {
		return !0;
	}
	function Ln() {
		return !1;
	}
	function Rn(e) {
		function t(t, n, r, i, a) {
			for (var o in this._reactName = t, this._targetInst = r, this.type = n, this.nativeEvent = i, this.target = a, this.currentTarget = null, e) e.hasOwnProperty(o) && (t = e[o], this[o] = t ? t(i) : i[o]);
			return this.isDefaultPrevented = (i.defaultPrevented == null ? !1 === i.returnValue : i.defaultPrevented) ? In : Ln, this.isPropagationStopped = Ln, this;
		}
		return T(t.prototype, {
			preventDefault: function() {
				this.defaultPrevented = !0;
				var e = this.nativeEvent;
				e && (e.preventDefault ? e.preventDefault() : typeof e.returnValue != "unknown" && (e.returnValue = !1), this.isDefaultPrevented = In);
			},
			stopPropagation: function() {
				var e = this.nativeEvent;
				e && (e.stopPropagation ? e.stopPropagation() : typeof e.cancelBubble != "unknown" && (e.cancelBubble = !0), this.isPropagationStopped = In);
			},
			persist: function() {},
			isPersistent: In
		}), t;
	}
	var zn = {
		eventPhase: 0,
		bubbles: 0,
		cancelable: 0,
		timeStamp: function(e) {
			return e.timeStamp || Date.now();
		},
		defaultPrevented: 0,
		isTrusted: 0
	}, Bn = Rn(zn), Vn = T({}, zn, {
		view: 0,
		detail: 0
	}), Hn = Rn(Vn), Un, Wn, Gn, Kn = T({}, Vn, {
		screenX: 0,
		screenY: 0,
		clientX: 0,
		clientY: 0,
		pageX: 0,
		pageY: 0,
		ctrlKey: 0,
		shiftKey: 0,
		altKey: 0,
		metaKey: 0,
		getModifierState: rr,
		button: 0,
		buttons: 0,
		relatedTarget: function(e) {
			return e.relatedTarget === void 0 ? e.fromElement === e.srcElement ? e.toElement : e.fromElement : e.relatedTarget;
		},
		movementX: function(e) {
			return "movementX" in e ? e.movementX : (e !== Gn && (Gn && e.type === "mousemove" ? (Un = e.screenX - Gn.screenX, Wn = e.screenY - Gn.screenY) : Wn = Un = 0, Gn = e), Un);
		},
		movementY: function(e) {
			return "movementY" in e ? e.movementY : Wn;
		}
	}), qn = Rn(Kn), Jn = Rn(T({}, Kn, { dataTransfer: 0 })), Yn = Rn(T({}, Vn, { relatedTarget: 0 })), Xn = Rn(T({}, zn, {
		animationName: 0,
		elapsedTime: 0,
		pseudoElement: 0
	})), Zn = Rn(T({}, zn, { clipboardData: function(e) {
		return "clipboardData" in e ? e.clipboardData : window.clipboardData;
	} })), Qn = Rn(T({}, zn, { data: 0 })), $n = {
		Esc: "Escape",
		Spacebar: " ",
		Left: "ArrowLeft",
		Up: "ArrowUp",
		Right: "ArrowRight",
		Down: "ArrowDown",
		Del: "Delete",
		Win: "OS",
		Menu: "ContextMenu",
		Apps: "ContextMenu",
		Scroll: "ScrollLock",
		MozPrintableKey: "Unidentified"
	}, er = {
		8: "Backspace",
		9: "Tab",
		12: "Clear",
		13: "Enter",
		16: "Shift",
		17: "Control",
		18: "Alt",
		19: "Pause",
		20: "CapsLock",
		27: "Escape",
		32: " ",
		33: "PageUp",
		34: "PageDown",
		35: "End",
		36: "Home",
		37: "ArrowLeft",
		38: "ArrowUp",
		39: "ArrowRight",
		40: "ArrowDown",
		45: "Insert",
		46: "Delete",
		112: "F1",
		113: "F2",
		114: "F3",
		115: "F4",
		116: "F5",
		117: "F6",
		118: "F7",
		119: "F8",
		120: "F9",
		121: "F10",
		122: "F11",
		123: "F12",
		144: "NumLock",
		145: "ScrollLock",
		224: "Meta"
	}, tr = {
		Alt: "altKey",
		Control: "ctrlKey",
		Meta: "metaKey",
		Shift: "shiftKey"
	};
	function nr(e) {
		var t = this.nativeEvent;
		return t.getModifierState ? t.getModifierState(e) : (e = tr[e]) ? !!t[e] : !1;
	}
	function rr() {
		return nr;
	}
	var ir = Rn(T({}, Vn, {
		key: function(e) {
			if (e.key) {
				var t = $n[e.key] || e.key;
				if (t !== "Unidentified") return t;
			}
			return e.type === "keypress" ? (e = Fn(e), e === 13 ? "Enter" : String.fromCharCode(e)) : e.type === "keydown" || e.type === "keyup" ? er[e.keyCode] || "Unidentified" : "";
		},
		code: 0,
		location: 0,
		ctrlKey: 0,
		shiftKey: 0,
		altKey: 0,
		metaKey: 0,
		repeat: 0,
		locale: 0,
		getModifierState: rr,
		charCode: function(e) {
			return e.type === "keypress" ? Fn(e) : 0;
		},
		keyCode: function(e) {
			return e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
		},
		which: function(e) {
			return e.type === "keypress" ? Fn(e) : e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
		}
	})), ar = Rn(T({}, Kn, {
		pointerId: 0,
		width: 0,
		height: 0,
		pressure: 0,
		tangentialPressure: 0,
		tiltX: 0,
		tiltY: 0,
		twist: 0,
		pointerType: 0,
		isPrimary: 0
	})), or = Rn(T({}, zn, { submitter: 0 })), sr = Rn(T({}, Vn, {
		touches: 0,
		targetTouches: 0,
		changedTouches: 0,
		altKey: 0,
		metaKey: 0,
		ctrlKey: 0,
		shiftKey: 0,
		getModifierState: rr
	})), cr = Rn(T({}, zn, {
		propertyName: 0,
		elapsedTime: 0,
		pseudoElement: 0
	})), lr = Rn(T({}, Kn, {
		deltaX: function(e) {
			return "deltaX" in e ? e.deltaX : "wheelDeltaX" in e ? -e.wheelDeltaX : 0;
		},
		deltaY: function(e) {
			return "deltaY" in e ? e.deltaY : "wheelDeltaY" in e ? -e.wheelDeltaY : "wheelDelta" in e ? -e.wheelDelta : 0;
		},
		deltaZ: 0,
		deltaMode: 0
	})), ur = Rn(T({}, zn, {
		newState: 0,
		oldState: 0,
		source: 0
	})), dr = [
		9,
		13,
		27,
		32
	], z = On && "CompositionEvent" in window, fr = null;
	On && "documentMode" in document && (fr = document.documentMode);
	var pr = On && "TextEvent" in window && !fr, mr = On && (!z || fr && 8 < fr && 11 >= fr), hr = " ", gr = !1;
	function _r(e, t) {
		switch (e) {
			case "keyup": return dr.indexOf(t.keyCode) !== -1;
			case "keydown": return t.keyCode !== 229;
			case "keypress":
			case "mousedown":
			case "focusout": return !0;
			default: return !1;
		}
	}
	function vr(e) {
		return e = e.detail, typeof e == "object" && "data" in e ? e.data : null;
	}
	var yr = !1;
	function br(e, t) {
		switch (e) {
			case "compositionend": return vr(t);
			case "keypress": return t.which === 32 ? (gr = !0, hr) : null;
			case "textInput": return e = t.data, e === hr && gr ? null : e;
			default: return null;
		}
	}
	function xr(e, t) {
		if (yr) return e === "compositionend" || !z && _r(e, t) ? (e = Pn(), Nn = Mn = jn = null, yr = !1, e) : null;
		switch (e) {
			case "paste": return null;
			case "keypress":
				if (!(t.ctrlKey || t.altKey || t.metaKey) || t.ctrlKey && t.altKey) {
					if (t.char && 1 < t.char.length) return t.char;
					if (t.which) return String.fromCharCode(t.which);
				}
				return null;
			case "compositionend": return mr && t.locale !== "ko" ? null : t.data;
			default: return null;
		}
	}
	var Sr = {
		color: !0,
		date: !0,
		datetime: !0,
		"datetime-local": !0,
		email: !0,
		month: !0,
		number: !0,
		password: !0,
		range: !0,
		search: !0,
		tel: !0,
		text: !0,
		time: !0,
		url: !0,
		week: !0
	};
	function Cr(e) {
		var t = e && e.nodeName && e.nodeName.toLowerCase();
		return t === "input" ? !!Sr[e.type] : t === "textarea";
	}
	function wr(e, t, n, r) {
		Sn ? Cn ? Cn.push(r) : Cn = [r] : Sn = r, t = Jf(t, "onChange"), 0 < t.length && (n = new Bn("onChange", "change", null, n, r), e.push({
			event: n,
			listeners: t
		}));
	}
	var Tr = null, Er = null;
	function Dr(e) {
		Vf(e, 0);
	}
	function Or(e) {
		if (nn(It(e))) return e;
	}
	function kr(e, t) {
		if (e === "change") return t;
	}
	var Ar = !1;
	if (On) {
		var jr;
		if (On) {
			var Mr = "oninput" in document;
			if (!Mr) {
				var Nr = document.createElement("div");
				Nr.setAttribute("oninput", "return;"), Mr = typeof Nr.oninput == "function";
			}
			jr = Mr;
		} else jr = !1;
		Ar = jr && (!document.documentMode || 9 < document.documentMode);
	}
	function Pr() {
		Tr && (Tr.detachEvent("onpropertychange", Fr), Er = Tr = null);
	}
	function Fr(e) {
		if (e.propertyName === "value" && Or(Er)) {
			var t = [];
			wr(t, Er, e, xn(e)), En(Dr, t);
		}
	}
	function Ir(e, t, n) {
		e === "focusin" ? (Pr(), Tr = t, Er = n, Tr.attachEvent("onpropertychange", Fr)) : e === "focusout" && Pr();
	}
	function Lr(e) {
		if (e === "selectionchange" || e === "keyup" || e === "keydown") return Or(Er);
	}
	function Rr(e, t) {
		if (e === "click") return Or(t);
	}
	function zr(e, t) {
		if (e === "input" || e === "change") return Or(t);
	}
	function Br(e, t) {
		return e === t && (e !== 0 || 1 / e == 1 / t) || e !== e && t !== t;
	}
	var Vr = typeof Object.is == "function" ? Object.is : Br;
	function Hr(e, t) {
		if (Vr(e, t)) return !0;
		if (typeof e != "object" || !e || typeof t != "object" || !t) return !1;
		var n = Object.keys(e), r = Object.keys(t);
		if (n.length !== r.length) return !1;
		for (r = 0; r < n.length; r++) {
			var i = n[r];
			if (!Le.call(t, i) || !Vr(e[i], t[i])) return !1;
		}
		return !0;
	}
	function Ur(e) {
		if (e ||= typeof document < "u" ? document : void 0, e === void 0) return null;
		try {
			return e.activeElement || e.body;
		} catch {
			return e.body;
		}
	}
	function Wr(e) {
		for (; e && e.firstChild;) e = e.firstChild;
		return e;
	}
	function Gr(e, t) {
		var n = Wr(e);
		e = 0;
		for (var r; n;) {
			if (n.nodeType === 3) {
				if (r = e + n.textContent.length, e <= t && r >= t) return {
					node: n,
					offset: t - e
				};
				e = r;
			}
			e: {
				for (; n;) {
					if (n.nextSibling) {
						n = n.nextSibling;
						break e;
					}
					n = n.parentNode;
				}
				n = void 0;
			}
			n = Wr(n);
		}
	}
	function Kr(e, t) {
		return e && t ? e === t ? !0 : e && e.nodeType === 3 ? !1 : t && t.nodeType === 3 ? Kr(e, t.parentNode) : "contains" in e ? e.contains(t) : e.compareDocumentPosition ? !!(e.compareDocumentPosition(t) & 16) : !1 : !1;
	}
	function qr(e) {
		e = e != null && e.ownerDocument != null && e.ownerDocument.defaultView != null ? e.ownerDocument.defaultView : window;
		for (var t = Ur(e.document); t instanceof e.HTMLIFrameElement;) {
			try {
				var n = typeof t.contentWindow.location.href == "string";
			} catch {
				n = !1;
			}
			if (n) e = t.contentWindow;
			else break;
			t = Ur(e.document);
		}
		return t;
	}
	function Jr(e) {
		var t = e && e.nodeName && e.nodeName.toLowerCase();
		return t && (t === "input" && (e.type === "text" || e.type === "search" || e.type === "tel" || e.type === "url" || e.type === "password") || t === "textarea" || e.contentEditable === "true");
	}
	var Yr = On && "documentMode" in document && 11 >= document.documentMode, Xr = null, Zr = null, Qr = null, $r = !1;
	function ei(e, t, n) {
		var r = n.window === n ? n.document : n.nodeType === 9 ? n : n.ownerDocument;
		$r || Xr == null || Xr !== Ur(r) || (r = Xr, "selectionStart" in r && Jr(r) ? r = {
			start: r.selectionStart,
			end: r.selectionEnd
		} : (r = (r.ownerDocument && r.ownerDocument.defaultView || window).getSelection(), r = {
			anchorNode: r.anchorNode,
			anchorOffset: r.anchorOffset,
			focusNode: r.focusNode,
			focusOffset: r.focusOffset
		}), Qr && Hr(Qr, r) || (Qr = r, r = Jf(Zr, "onSelect"), 0 < r.length && (t = new Bn("onSelect", "select", null, t, n), e.push({
			event: t,
			listeners: r
		}), t.target = Xr)));
	}
	function ti(e, t) {
		var n = {};
		return n[e.toLowerCase()] = t.toLowerCase(), n["Webkit" + e] = "webkit" + t, n["Moz" + e] = "moz" + t, n;
	}
	var ni = {
		animationend: ti("Animation", "AnimationEnd"),
		animationiteration: ti("Animation", "AnimationIteration"),
		animationstart: ti("Animation", "AnimationStart"),
		transitionrun: ti("Transition", "TransitionRun"),
		transitionstart: ti("Transition", "TransitionStart"),
		transitioncancel: ti("Transition", "TransitionCancel"),
		transitionend: ti("Transition", "TransitionEnd")
	}, ri = {}, ii = {};
	On && (ii = document.createElement("div").style, "AnimationEvent" in window || (delete ni.animationend.animation, delete ni.animationiteration.animation, delete ni.animationstart.animation), "TransitionEvent" in window || delete ni.transitionend.transition);
	function ai(e) {
		if (ri[e]) return ri[e];
		if (!ni[e]) return e;
		var t = ni[e], n;
		for (n in t) if (t.hasOwnProperty(n) && n in ii) return ri[e] = t[n];
		return e;
	}
	var oi = ai("animationend"), si = ai("animationiteration"), ci = ai("animationstart"), li = ai("transitionrun"), ui = ai("transitionstart"), di = ai("transitioncancel"), fi = ai("transitionend"), pi = /* @__PURE__ */ new Map(), mi = "abort auxClick beforeToggle cancel canPlay canPlayThrough click close contextMenu copy cut drag dragEnd dragEnter dragExit dragLeave dragOver dragStart drop durationChange emptied encrypted ended error fullscreenChange fullscreenError gotPointerCapture input invalid keyDown keyPress keyUp load loadedData loadedMetadata loadStart lostPointerCapture mouseDown mouseMove mouseOut mouseOver mouseUp paste pause play playing pointerCancel pointerDown pointerMove pointerOut pointerOver pointerUp progress rateChange reset resize seeked seeking stalled submit suspend timeUpdate touchCancel touchEnd touchStart volumeChange scroll toggle touchMove waiting wheel".split(" ");
	mi.push("scrollEnd");
	function hi(e, t) {
		pi.set(e, t), Ht(t, [e]);
	}
	var gi = 0;
	function _i(e, t) {
		if (e.name != null && e.name !== "auto") return e.name;
		if (t.autoName !== null) return t.autoName;
		e = bd.identifierPrefix;
		var n = gi++;
		return e = "_" + e + "t_" + n.toString(32) + "_", t.autoName = e;
	}
	function vi(e) {
		if (e == null || typeof e == "string") return e;
		var t = null, n = Od;
		if (n !== null) for (var r = 0; r < n.length; r++) {
			var i = e[n[r]];
			if (i != null) {
				if (i === "none") return "none";
				t = t == null ? i : t + (" " + i);
			}
		}
		return t ?? e.default;
	}
	function yi(e, t) {
		return e = vi(e), t = vi(t), t == null ? e === "auto" ? null : e : t === "auto" ? null : t;
	}
	var bi = typeof reportError == "function" ? reportError : function(e) {
		if (typeof window == "object" && typeof window.ErrorEvent == "function") {
			var t = new window.ErrorEvent("error", {
				bubbles: !0,
				cancelable: !0,
				message: typeof e == "object" && e && typeof e.message == "string" ? String(e.message) : String(e),
				error: e
			});
			if (!window.dispatchEvent(t)) return;
		} else if (typeof process == "object" && typeof process.emit == "function") {
			process.emit("uncaughtException", e);
			return;
		}
		console.error(e);
	}, xi = [], Si = 0, Ci = 0;
	function wi() {
		for (var e = Si, t = Ci = Si = 0; t < e;) {
			var n = xi[t];
			xi[t++] = null;
			var r = xi[t];
			xi[t++] = null;
			var i = xi[t];
			xi[t++] = null;
			var a = xi[t];
			if (xi[t++] = null, r !== null && i !== null) {
				var o = r.pending;
				o === null ? i.next = i : (i.next = o.next, o.next = i), r.pending = i;
			}
			a !== 0 && Oi(n, i, a);
		}
	}
	function Ti(e, t, n, r) {
		xi[Si++] = e, xi[Si++] = t, xi[Si++] = n, xi[Si++] = r, Ci |= r, e.lanes |= r, e = e.alternate, e !== null && (e.lanes |= r);
	}
	function Ei(e, t, n, r) {
		return Ti(e, t, n, r), ki(e);
	}
	function Di(e, t) {
		return Ti(e, null, null, t), ki(e);
	}
	function Oi(e, t, n) {
		e.lanes |= n;
		var r = e.alternate;
		r !== null && (r.lanes |= n);
		for (var i = !1, a = e.return; a !== null;) a.childLanes |= n, r = a.alternate, r !== null && (r.childLanes |= n), a.tag === 22 && (e = a.stateNode, e === null || e._visibility & 1 || (i = !0)), e = a, a = a.return;
		return e.tag === 3 ? (a = e.stateNode, i && t !== null && (i = 31 - et(n), e = a.hiddenUpdates, r = e[i], r === null ? e[i] = [t] : r.push(t), t.lane = n | 536870912), a) : null;
	}
	function ki(e) {
		if (50 < kd) throw kd = 0, Ad = null, Error(i(185));
		for (var t = e.return; t !== null;) e = t, t = e.return;
		return e.tag === 3 ? e.stateNode : null;
	}
	var Ai = {};
	function ji(e, t, n, r) {
		this.tag = e, this.key = n, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = t, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = r, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
	}
	function Mi(e, t, n, r) {
		return new ji(e, t, n, r);
	}
	function Ni(e) {
		return e = e.prototype, !(!e || !e.isReactComponent);
	}
	function Pi(e, t) {
		var n = e.alternate;
		return n === null ? (n = Mi(e.tag, t, e.key, e.mode), n.elementType = e.elementType, n.type = e.type, n.stateNode = e.stateNode, n.alternate = e, e.alternate = n) : (n.pendingProps = t, n.type = e.type, n.flags = 0, n.subtreeFlags = 0, n.deletions = null), n.flags = e.flags & 0x47f00000, n.childLanes = e.childLanes, n.lanes = e.lanes, n.child = e.child, n.memoizedProps = e.memoizedProps, n.memoizedState = e.memoizedState, n.updateQueue = e.updateQueue, t = e.dependencies, n.dependencies = t === null ? null : {
			lanes: t.lanes,
			firstContext: t.firstContext
		}, n.sibling = e.sibling, n.index = e.index, n.ref = e.ref, n.refCleanup = e.refCleanup, n;
	}
	function Fi(e, t) {
		e.flags &= 0x47f00002;
		var n = e.alternate;
		return n === null ? (e.childLanes = 0, e.lanes = t, e.child = null, e.subtreeFlags = 0, e.memoizedProps = null, e.memoizedState = null, e.updateQueue = null, e.dependencies = null, e.stateNode = null) : (e.childLanes = n.childLanes, e.lanes = n.lanes, e.child = n.child, e.subtreeFlags = 0, e.deletions = null, e.memoizedProps = n.memoizedProps, e.memoizedState = n.memoizedState, e.updateQueue = n.updateQueue, e.type = n.type, t = n.dependencies, e.dependencies = t === null ? null : {
			lanes: t.lanes,
			firstContext: t.firstContext
		}), e;
	}
	function Ii(e, t, n, r, a, o) {
		var s = 0;
		if (r = e, typeof r == "function") Ni(r) && (s = 1);
		else if (typeof r == "string") s = qm(e, n, Se.current) ? 26 : e === "html" || e === "head" || e === "body" ? 27 : 5;
		else e: switch (r) {
			case ce: return e = Mi(31, n, t, a), e.elementType = ce, e.lanes = o, e;
			case ne: return Li(n.children, a, o, t);
			case re:
				s = 8, a |= 24;
				break;
			case ie: return e = Mi(12, n, t, a | 2), e.elementType = ie, e.lanes = o, e;
			case j: return e = Mi(13, n, t, a), e.elementType = j, e.lanes = o, e;
			case oe: return e = Mi(19, n, t, a), e.elementType = oe, e.lanes = o, e;
			case le:
			case de: return e = a | 32, e = Mi(30, n, t, e), e.elementType = de, e.lanes = o, e.stateNode = {
				autoName: null,
				paired: null,
				clones: null,
				ref: null
			}, e;
			default:
				if (typeof r == "object" && r) switch (r.$$typeof) {
					case A:
						s = 10;
						break e;
					case k:
						s = 9;
						break e;
					case ae:
						s = 11;
						break e;
					case M:
						s = 14;
						break e;
					case se:
						s = 16, r = null;
						break e;
				}
				s = 29, n = Error(i(130, e === null ? "null" : typeof e, "")), r = null;
		}
		return t = Mi(s, n, t, a), t.elementType = e, t.type = r, t.lanes = o, t;
	}
	function Li(e, t, n, r) {
		return e = Mi(7, e, r, t), e.lanes = n, e;
	}
	function Ri(e, t, n) {
		return e = Mi(6, e, null, t), e.lanes = n, e;
	}
	function zi(e) {
		var t = Mi(18, null, null, 0);
		return t.stateNode = e, t;
	}
	function Bi(e, t, n) {
		return t = Mi(4, e.children === null ? [] : e.children, e.key, t), t.lanes = n, t.stateNode = {
			containerInfo: e.containerInfo,
			pendingChildren: null,
			implementation: e.implementation
		}, t;
	}
	var Vi = /* @__PURE__ */ new WeakMap();
	function Hi(e, t) {
		if (typeof e == "object" && e) {
			var n = Vi.get(e);
			return n === void 0 ? (t = {
				value: e,
				source: t,
				stack: Ie(t)
			}, Vi.set(e, t), t) : n;
		}
		return {
			value: e,
			source: t,
			stack: Ie(t)
		};
	}
	var Ui = [], Wi = 0, Gi = null, Ki = 0, qi = [], Ji = 0, Yi = null, Xi = 1, Zi = "";
	function Qi(e, t) {
		Ui[Wi++] = Ki, Ui[Wi++] = Gi, Gi = e, Ki = t;
	}
	function $i(e, t, n) {
		qi[Ji++] = Xi, qi[Ji++] = Zi, qi[Ji++] = Yi, Yi = e;
		var r = Xi;
		e = Zi;
		var i = 32 - et(r) - 1;
		r &= ~(1 << i), n += 1;
		var a = 32 - et(t) + i;
		if (30 < a) {
			var o = i - i % 5;
			a = (r & (1 << o) - 1).toString(32), r >>= o, i -= o, Xi = 1 << 32 - et(t) + i | n << i | r, Zi = a + e;
		} else Xi = 1 << a | n << i | r, Zi = e;
	}
	function ea(e) {
		e.return !== null && (Qi(e, 1), $i(e, 1, 0));
	}
	function ta(e) {
		for (; e === Gi;) Gi = Ui[--Wi], Ui[Wi] = null, Ki = Ui[--Wi], Ui[Wi] = null;
		for (; e === Yi;) Yi = qi[--Ji], qi[Ji] = null, Zi = qi[--Ji], qi[Ji] = null, Xi = qi[--Ji], qi[Ji] = null;
	}
	function na(e, t) {
		qi[Ji++] = Xi, qi[Ji++] = Zi, qi[Ji++] = Yi, Xi = t.id, Zi = t.overflow, Yi = e;
	}
	var ra = null, B = null, V = !1, ia = null, aa = !1, oa = Error(i(519));
	function sa(e) {
		throw pa(Hi(Error(i(418, 1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML", "")), e)), oa;
	}
	function ca(e) {
		var t = e.stateNode, n = e.type, r = e.memoizedProps;
		switch (t[wt] = e, t[Tt] = r, n) {
			case "dialog":
				Q("cancel", t), Q("close", t);
				break;
			case "iframe":
			case "object":
			case "embed":
				Q("load", t);
				break;
			case "video":
			case "audio":
				for (n = 0; n < zf.length; n++) Q(zf[n], t);
				break;
			case "source":
				Q("error", t);
				break;
			case "img":
			case "image":
			case "link":
				Q("error", t), Q("load", t);
				break;
			case "details":
				Q("toggle", t);
				break;
			case "input":
				Q("invalid", t), sn(t, r.value, r.defaultValue, r.checked, r.defaultChecked, r.type, r.name, !0);
				break;
			case "select":
				Q("invalid", t);
				break;
			case "textarea": Q("invalid", t), R(t, r.value, r.defaultValue, r.children);
		}
		n = r.children, typeof n != "string" && typeof n != "number" && typeof n != "bigint" || t.textContent === "" + n || !0 === r.suppressHydrationWarning || ep(t.textContent, n) ? (r.popover != null && (Q("beforetoggle", t), Q("toggle", t)), r.onScroll != null && Q("scroll", t), r.onScrollEnd != null && Q("scrollend", t), r.onClick != null && (t.onclick = yn), t = !0) : t = !1, t || sa(e, !0);
	}
	function la(e) {
		for (ra = e.return; ra;) switch (ra.tag) {
			case 5:
			case 31:
			case 13:
				aa = !1;
				return;
			case 27:
			case 3:
				aa = !0;
				return;
			default: ra = ra.return;
		}
	}
	function ua(e) {
		if (e !== ra) return !1;
		if (!V) return la(e), V = !0, !1;
		var t = e.tag, n;
		if ((n = t !== 3 && t !== 27) && ((n = t === 5) && (n = e.type, n = n === "form" || n === "button" || pp(e.type, e.memoizedProps)), n = !n), n && B && sa(e), la(e), t === 13) {
			if (e = e.memoizedState, e = e === null ? null : e.dehydrated, !e) throw Error(i(317));
			B = dm(e);
		} else if (t === 31) {
			if (e = e.memoizedState, e = e === null ? null : e.dehydrated, !e) throw Error(i(317));
			B = dm(e);
		} else t === 27 ? (t = B, Sp(e.type) ? (e = um, um = null, B = e) : B = t) : B = ra ? lm(e.stateNode.nextSibling) : null;
		return !0;
	}
	function da() {
		B = ra = null, V = !1;
	}
	function fa() {
		var e = ia;
		return e !== null && (fd === null ? fd = e : fd.push.apply(fd, e), ia = null), e;
	}
	function pa(e) {
		ia === null ? ia = [e] : ia.push(e);
	}
	var ma = be(null), ha = null, ga = null;
	function _a(e, t, n) {
		I(ma, t._currentValue), t._currentValue = n;
	}
	function va(e) {
		e._currentValue = ma.current, xe(ma);
	}
	function ya(e, t, n) {
		for (; e !== null;) {
			var r = e.alternate;
			if ((e.childLanes & t) === t ? r !== null && (r.childLanes & t) !== t && (r.childLanes |= t) : (e.childLanes |= t, r !== null && (r.childLanes |= t)), e === n) break;
			e = e.return;
		}
	}
	function ba(e, t, n, r) {
		var a = e.child;
		for (a !== null && (a.return = e); a !== null;) {
			var o = a.dependencies;
			if (o !== null) {
				var s = a.child;
				o = o.firstContext;
				e: for (; o !== null;) {
					var c = o;
					o = a;
					for (var l = 0; l < t.length; l++) if (c.context === t[l]) {
						o.lanes |= n, c = o.alternate, c !== null && (c.lanes |= n), ya(o.return, n, e), r || (s = null);
						break e;
					}
					o = c.next;
				}
			} else if (a.tag === 18) {
				if (s = a.return, s === null) throw Error(i(341));
				s.lanes |= n, o = s.alternate, o !== null && (o.lanes |= n), ya(s, n, e), s = null;
			} else a.tag === 13 && a.memoizedState !== null && a.memoizedState.dehydrated === null ? (a.lanes |= n, s = a.alternate, s !== null && (s.lanes |= n), ya(a.return, n, e), s = a.child, s = s === null ? null : s.sibling) : s = a.child;
			if (s !== null) s.return = a;
			else for (s = a; s !== null;) {
				if (s === e) {
					s = null;
					break;
				}
				if (a = s.sibling, a !== null) {
					a.return = s.return, s = a;
					break;
				}
				s = s.return;
			}
			a = s;
		}
	}
	function xa(e, t, n, r) {
		e = null;
		for (var a = t, o = !1; a !== null;) {
			if (!o) {
				if (a.flags & 524288) o = !0;
				else if (a.flags & 262144) break;
			}
			if (a.tag === 10) {
				var s = a.alternate;
				if (s === null) throw Error(i(387));
				if (s = s.memoizedProps, s !== null) {
					var c = a.type;
					Vr(a.pendingProps.value, s.value) || (e === null ? e = [c] : e.push(c));
				}
			} else if (a === Te.current) {
				if (s = a.alternate, s === null) throw Error(i(387));
				s.memoizedState.memoizedState !== a.memoizedState.memoizedState && (e === null ? e = [sh] : e.push(sh));
			}
			a = a.return;
		}
		return e !== null && ba(t, e, n, r), t.flags |= 262144, e !== null;
	}
	function Sa(e) {
		for (e = e.firstContext; e !== null;) {
			if (!Vr(e.context._currentValue, e.memoizedValue)) return !0;
			e = e.next;
		}
		return !1;
	}
	function Ca(e) {
		ha = e, ga = null, e = e.dependencies, e !== null && (e.firstContext = null);
	}
	function wa(e) {
		return Ea(ha, e);
	}
	function Ta(e, t) {
		return ha === null && Ca(e), Ea(e, t);
	}
	function Ea(e, t) {
		var n = t._currentValue;
		if (t = {
			context: t,
			memoizedValue: n,
			next: null
		}, ga === null) {
			if (e === null) throw Error(i(308));
			ga = t, e.dependencies = {
				lanes: 0,
				firstContext: t
			}, e.flags |= 524288;
		} else ga = ga.next = t;
		return n;
	}
	var Da = typeof AbortController < "u" ? AbortController : function() {
		var e = [], t = this.signal = {
			aborted: !1,
			addEventListener: function(t, n) {
				e.push(n);
			}
		};
		this.abort = function() {
			t.aborted = !0, e.forEach(function(e) {
				return e();
			});
		};
	}, Oa = t.unstable_scheduleCallback, ka = t.unstable_NormalPriority, Aa = {
		$$typeof: A,
		Consumer: null,
		Provider: null,
		_currentValue: null,
		_currentValue2: null,
		_threadCount: 0
	};
	function ja() {
		return {
			controller: new Da(),
			data: /* @__PURE__ */ new Map(),
			refCount: 0
		};
	}
	function Ma(e) {
		e.refCount--, e.refCount === 0 && Oa(ka, function() {
			e.controller.abort();
		});
	}
	function Na(e, t) {
		if (e.pendingLanes & 4194048) {
			var n = e.transitionTypes;
			for (n === null && (n = e.transitionTypes = []), e = 0; e < t.length; e++) {
				var r = t[e];
				n.indexOf(r) === -1 && n.push(r);
			}
		}
	}
	var Pa = null;
	function Fa(e) {
		var t = e.transitionTypes;
		return e.transitionTypes = null, t;
	}
	var Ia = null, La = 0, Ra = 0, za = null;
	function Ba(e, t) {
		if (Ia === null) {
			var n = Ia = [];
			La = 0, Ra = Pf(), za = {
				status: "pending",
				value: void 0,
				then: function(e) {
					n.push(e);
				}
			};
		}
		return La++, t.then(Va, Va), t;
	}
	function Va() {
		if (--La === 0 && (Pa = null, Ia !== null)) {
			za !== null && (za.status = "fulfilled");
			var e = Ia;
			Ia = null, Ra = 0, za = null;
			for (var t = 0; t < e.length; t++) (0, e[t])();
		}
	}
	function Ha(e, t) {
		var n = [], r = {
			status: "pending",
			value: null,
			reason: null,
			then: function(e) {
				n.push(e);
			}
		};
		return e.then(function() {
			r.status = "fulfilled", r.value = t;
			for (var e = 0; e < n.length; e++) (0, n[e])(t);
		}, function(e) {
			for (r.status = "rejected", r.reason = e, e = 0; e < n.length; e++) (0, n[e])(void 0);
		}), r;
	}
	var Ua = P.S;
	P.S = function(e, t) {
		if (hd = He(), typeof t == "object" && t && typeof t.then == "function" && Ba(e, t), Pa !== null) for (var n = bf; n !== null;) Na(n, Pa), n = n.next;
		if (n = e.types, n !== null) {
			for (var r = bf; r !== null;) Na(r, n), r = r.next;
			if (Ra !== 0) {
				r = Pa, r === null && (r = Pa = []);
				for (var i = 0; i < n.length; i++) {
					var a = n[i];
					r.indexOf(a) === -1 && r.push(a);
				}
			}
		}
		Ua !== null && Ua(e, t);
	};
	var Wa = be(null);
	function Ga() {
		var e = Wa.current;
		return e === null ? q.pooledCache : e;
	}
	function Ka(e, t) {
		t === null ? I(Wa, Wa.current) : I(Wa, t.pool);
	}
	function qa() {
		var e = Ga();
		return e === null ? null : {
			parent: Aa._currentValue,
			pool: e
		};
	}
	var Ja = Error(i(460)), Ya = Error(i(474)), Xa = Error(i(542)), Za = { then: function() {} };
	function Qa(e) {
		return e = e.status, e === "fulfilled" || e === "rejected";
	}
	function $a(e, t, n) {
		switch (n = e[n], n === void 0 ? e.push(t) : n !== t && (t.then(yn, yn), t = n), t.status) {
			case "fulfilled": return t.value;
			case "rejected": throw e = t.reason, ro(e), e === void 0 && !("reason" in t) ? Error(i(600)) : e;
			default:
				if (typeof t.status == "string") t.then(yn, yn);
				else {
					if (e = q, e !== null && 100 < e.shellSuspendCounter) throw Error(i(482));
					e = t, e.status = "pending", e.then(function(e) {
						if (t.status === "pending") {
							var n = t;
							n.status = "fulfilled", n.value = e;
						}
					}, function(e) {
						if (t.status === "pending") {
							var n = t;
							n.status = "rejected", n.reason = e;
						}
					});
				}
				switch (t.status) {
					case "fulfilled": return t.value;
					case "rejected": throw e = t.reason, ro(e), e;
				}
				throw to = t, Ja;
		}
	}
	function eo(e) {
		try {
			return (0, e._init)(e._payload);
		} catch (e) {
			throw typeof e == "object" && e && typeof e.then == "function" ? (to = e, Ja) : e;
		}
	}
	var to = null;
	function no() {
		if (to === null) throw Error(i(459));
		var e = to;
		return to = null, e;
	}
	function ro(e) {
		if (e === Ja || e === Xa) throw Error(i(483));
	}
	var io = null, ao = 0;
	function oo(e) {
		var t = ao;
		return ao += 1, io === null && (io = []), $a(io, e, t);
	}
	function so(e, t) {
		t = t.props.ref, e.ref = t === void 0 ? null : t;
	}
	function co(e, t) {
		throw t.$$typeof === E ? Error(i(525)) : (e = Object.prototype.toString.call(t), Error(i(31, e === "[object Object]" ? "object with keys {" + Object.keys(t).join(", ") + "}" : e)));
	}
	function lo(e) {
		function t(t, n) {
			if (e) {
				var r = t.deletions;
				r === null ? (t.deletions = [n], t.flags |= 16) : r.push(n);
			}
		}
		function n(n, r) {
			if (!e) return null;
			for (; r !== null;) t(n, r), r = r.sibling;
			return null;
		}
		function r(e) {
			for (var t = /* @__PURE__ */ new Map(); e !== null;) e.key === null ? t.set(e.index, e) : t.set(e.key, e), e = e.sibling;
			return t;
		}
		function a(e, t) {
			return e = Pi(e, t), e.index = 0, e.sibling = null, e;
		}
		function o(t, n, r) {
			return t.index = r, e ? (r = t.alternate, r === null ? (t.flags |= 0x8000002, n) : (r = r.index, r < n ? (t.flags |= 2, n) : r)) : (t.flags |= 1048576, n);
		}
		function s(t) {
			return e && t.alternate === null && (t.flags |= 0x8000002), t;
		}
		function c(e, t, n, r) {
			return t === null || t.tag !== 6 ? (t = Ri(n, e.mode, r), t.return = e, t) : (t = a(t, n), t.return = e, t);
		}
		function l(e, t, n, r) {
			var i = n.type;
			return i === ne ? (e = d(e, t, n.props.children, r, n.key), so(e, n), e) : t !== null && (t.elementType === i || typeof i == "object" && i && i.$$typeof === se && eo(i) === t.type) ? (t = a(t, n.props), so(t, n), t.return = e, t) : (t = Ii(n.type, n.key, n.props, null, e.mode, r), so(t, n), t.return = e, t);
		}
		function u(e, t, n, r) {
			return t === null || t.tag !== 4 || t.stateNode.containerInfo !== n.containerInfo || t.stateNode.implementation !== n.implementation ? (t = Bi(n, e.mode, r), t.return = e, t) : (t = a(t, n.children || []), t.return = e, t);
		}
		function d(e, t, n, r, i) {
			return t === null || t.tag !== 7 ? (t = Li(n, e.mode, r, i), t.return = e, t) : (t = a(t, n), t.return = e, t);
		}
		function f(e, t, n) {
			if (typeof t == "string" && t !== "" || typeof t == "number" || typeof t == "bigint") return t = Ri("" + t, e.mode, n), t.return = e, t;
			if (typeof t == "object" && t) {
				switch (t.$$typeof) {
					case D: return n = Ii(t.type, t.key, t.props, null, e.mode, n), so(n, t), n.return = e, n;
					case O: return t = Bi(t, e.mode, n), t.return = e, t;
					case se: return t = eo(t), f(e, t, n);
				}
				if (ge(t) || pe(t)) return t = Li(t, e.mode, n, null), t.return = e, t;
				if (typeof t.then == "function") return f(e, oo(t), n);
				if (t.$$typeof === A) return f(e, Ta(e, t), n);
				co(e, t);
			}
			return null;
		}
		function p(e, t, n, r) {
			var i = t === null ? null : t.key;
			if (typeof n == "string" && n !== "" || typeof n == "number" || typeof n == "bigint") return i === null ? c(e, t, "" + n, r) : null;
			if (typeof n == "object" && n) {
				switch (n.$$typeof) {
					case D: return n.key === i ? l(e, t, n, r) : null;
					case O: return n.key === i ? u(e, t, n, r) : null;
					case se: return n = eo(n), p(e, t, n, r);
				}
				if (ge(n) || pe(n)) return i === null ? d(e, t, n, r, null) : null;
				if (typeof n.then == "function") return p(e, t, oo(n), r);
				if (n.$$typeof === A) return p(e, t, Ta(e, n), r);
				co(e, n);
			}
			return null;
		}
		function m(e, t, n, r, i) {
			if (typeof r == "string" && r !== "" || typeof r == "number" || typeof r == "bigint") return e = e.get(n) || null, c(t, e, "" + r, i);
			if (typeof r == "object" && r) {
				switch (r.$$typeof) {
					case D: return e = e.get(r.key === null ? n : r.key) || null, l(t, e, r, i);
					case O: return e = e.get(r.key === null ? n : r.key) || null, u(t, e, r, i);
					case se: return r = eo(r), m(e, t, n, r, i);
				}
				if (ge(r) || pe(r)) return e = e.get(n) || null, d(t, e, r, i, null);
				if (typeof r.then == "function") return m(e, t, n, oo(r), i);
				if (r.$$typeof === A) return m(e, t, n, Ta(t, r), i);
				co(t, r);
			}
			return null;
		}
		function h(i, a, s, c) {
			for (var l = null, u = null, d = a, h = a = 0, g = null; d !== null && h < s.length; h++) {
				d.index > h ? (g = d, d = null) : g = d.sibling;
				var _ = p(i, d, s[h], c);
				if (_ === null) {
					d === null && (d = g);
					break;
				}
				e && d && _.alternate === null && t(i, d), a = o(_, a, h), u === null ? l = _ : u.sibling = _, u = _, d = g;
			}
			if (h === s.length) return n(i, d), V && Qi(i, h), l;
			if (d === null) {
				for (; h < s.length; h++) d = f(i, s[h], c), d !== null && (a = o(d, a, h), u === null ? l = d : u.sibling = d, u = d);
				return V && Qi(i, h), l;
			}
			for (d = r(d); h < s.length; h++) g = m(d, i, h, s[h], c), g !== null && (e && (_ = g.alternate, _ !== null && d.delete(_.key === null ? h : _.key)), a = o(g, a, h), u === null ? l = g : u.sibling = g, u = g);
			return e && d.forEach(function(e) {
				return t(i, e);
			}), V && Qi(i, h), l;
		}
		function g(a, s, c, l) {
			if (c == null) throw Error(i(151));
			for (var u = null, d = null, h = s, g = s = 0, _ = null, v = c.next(); h !== null && !v.done; g++, v = c.next()) {
				h.index > g ? (_ = h, h = null) : _ = h.sibling;
				var y = p(a, h, v.value, l);
				if (y === null) {
					h === null && (h = _);
					break;
				}
				e && h && y.alternate === null && t(a, h), s = o(y, s, g), d === null ? u = y : d.sibling = y, d = y, h = _;
			}
			if (v.done) return n(a, h), V && Qi(a, g), u;
			if (h === null) {
				for (; !v.done; g++, v = c.next()) v = f(a, v.value, l), v !== null && (s = o(v, s, g), d === null ? u = v : d.sibling = v, d = v);
				return V && Qi(a, g), u;
			}
			for (h = r(h); !v.done; g++, v = c.next()) v = m(h, a, g, v.value, l), v !== null && (e && (_ = v.alternate, _ !== null && h.delete(_.key === null ? g : _.key)), s = o(v, s, g), d === null ? u = v : d.sibling = v, d = v);
			return e && h.forEach(function(e) {
				return t(a, e);
			}), V && Qi(a, g), u;
		}
		function _(e, r, o, c) {
			if (typeof o == "object" && o && o.type === ne && o.key === null && o.props.ref === void 0 && (o = o.props.children), typeof o == "object" && o) {
				switch (o.$$typeof) {
					case D:
						e: {
							for (var l = o.key; r !== null;) {
								if (r.key === l) {
									if (l = o.type, l === ne) {
										if (r.tag === 7) {
											n(e, r.sibling), c = a(r, o.props.children), so(c, o), c.return = e, e = c;
											break e;
										}
									} else if (r.elementType === l || typeof l == "object" && l && l.$$typeof === se && eo(l) === r.type) {
										n(e, r.sibling), c = a(r, o.props), so(c, o), c.return = e, e = c;
										break e;
									}
									n(e, r);
									break;
								}
								t(e, r), r = r.sibling;
							}
							o.type === ne ? (c = Li(o.props.children, e.mode, c, o.key), so(c, o), c.return = e, e = c) : (c = Ii(o.type, o.key, o.props, null, e.mode, c), so(c, o), c.return = e, e = c);
						}
						return s(e);
					case O:
						e: {
							for (l = o.key; r !== null;) {
								if (r.key === l) {
									if (r.tag === 4 && r.stateNode.containerInfo === o.containerInfo && r.stateNode.implementation === o.implementation) {
										n(e, r.sibling), c = a(r, o.children || []), c.return = e, e = c;
										break e;
									}
									n(e, r);
									break;
								}
								t(e, r), r = r.sibling;
							}
							c = Bi(o, e.mode, c), c.return = e, e = c;
						}
						return s(e);
					case se: return o = eo(o), _(e, r, o, c);
				}
				if (ge(o)) return h(e, r, o, c);
				if (pe(o)) {
					if (l = pe(o), typeof l != "function") throw Error(i(150));
					return o = l.call(o), g(e, r, o, c);
				}
				if (typeof o.then == "function") return _(e, r, oo(o), c);
				if (o.$$typeof === A) return _(e, r, Ta(e, o), c);
				co(e, o);
			}
			return typeof o == "string" && o !== "" || typeof o == "number" || typeof o == "bigint" ? (o = "" + o, r !== null && r.tag === 6 ? (n(e, r.sibling), c = a(r, o), c.return = e, e = c) : (n(e, r), c = Ri(o, e.mode, c), c.return = e, e = c), s(e)) : n(e, r);
		}
		return function(e, t, n, r) {
			try {
				ao = 0;
				var i = _(e, t, n, r);
				return io = null, i;
			} catch (t) {
				if (t === Ja || t === Xa) throw t;
				var a = Mi(29, t, null, e.mode);
				return a.lanes = r, a.return = e, a;
			}
		};
	}
	var uo = lo(!0), fo = lo(!1), po = !1;
	function mo(e) {
		e.updateQueue = {
			baseState: e.memoizedState,
			firstBaseUpdate: null,
			lastBaseUpdate: null,
			shared: {
				pending: null,
				lanes: 0,
				hiddenCallbacks: null
			},
			callbacks: null
		};
	}
	function ho(e, t) {
		e = e.updateQueue, t.updateQueue === e && (t.updateQueue = {
			baseState: e.baseState,
			firstBaseUpdate: e.firstBaseUpdate,
			lastBaseUpdate: e.lastBaseUpdate,
			shared: e.shared,
			callbacks: null
		});
	}
	function go(e) {
		return {
			lane: e,
			tag: 0,
			payload: null,
			callback: null,
			next: null
		};
	}
	function _o(e, t, n) {
		var r = e.updateQueue;
		if (r === null) return null;
		if (r = r.shared, K & 2) {
			var i = r.pending;
			return i === null ? t.next = t : (t.next = i.next, i.next = t), r.pending = t, t = ki(e), Oi(e, null, n), t;
		}
		return Ti(e, r, t, n), ki(e);
	}
	function vo(e, t, n) {
		if (t = t.updateQueue, t !== null && (t = t.shared, n & 4194048)) {
			var r = t.lanes;
			r &= e.pendingLanes, n |= r, t.lanes = n, _t(e, n);
		}
	}
	function yo(e, t) {
		var n = e.updateQueue, r = e.alternate;
		if (r !== null && (r = r.updateQueue, n === r)) {
			var i = null, a = null;
			if (n = n.firstBaseUpdate, n !== null) {
				do {
					var o = {
						lane: n.lane,
						tag: n.tag,
						payload: n.payload,
						callback: null,
						next: null
					};
					a === null ? i = a = o : a = a.next = o, n = n.next;
				} while (n !== null);
				a === null ? i = a = t : a = a.next = t;
			} else i = a = t;
			n = {
				baseState: r.baseState,
				firstBaseUpdate: i,
				lastBaseUpdate: a,
				shared: r.shared,
				callbacks: r.callbacks
			}, e.updateQueue = n;
		} else e = n.lastBaseUpdate, e === null ? n.firstBaseUpdate = t : e.next = t, n.lastBaseUpdate = t;
	}
	var bo = !1;
	function xo() {
		if (bo) {
			var e = za;
			if (e !== null) throw e;
		}
	}
	function So(e, t, n, r) {
		bo = !1;
		var i = e.updateQueue;
		po = !1;
		var a = i.firstBaseUpdate, o = i.lastBaseUpdate, s = i.shared.pending;
		if (s !== null) {
			i.shared.pending = null;
			var c = s, l = c.next;
			c.next = null, o === null ? a = l : o.next = l, o = c;
			var u = e.alternate;
			u !== null && (u = u.updateQueue, s = u.lastBaseUpdate, s !== o && (s === null ? u.firstBaseUpdate = l : s.next = l, u.lastBaseUpdate = c));
		}
		if (a !== null) {
			var d = i.baseState;
			o = 0, u = l = c = null, s = a;
			do {
				var f = s.lane & -536870913, p = f !== s.lane;
				if (p ? (Y & f) === f : (r & f) === f) {
					f !== 0 && f === Ra && (bo = !0), u !== null && (u = u.next = {
						lane: 0,
						tag: s.tag,
						payload: s.payload,
						callback: null,
						next: null
					});
					e: {
						var m = e, h = s;
						f = t;
						var g = n;
						switch (h.tag) {
							case 1:
								if (m = h.payload, typeof m == "function") {
									d = m.call(g, d, f);
									break e;
								}
								d = m;
								break e;
							case 3: m.flags = m.flags & -65537 | 128;
							case 0:
								if (m = h.payload, f = typeof m == "function" ? m.call(g, d, f) : m, f == null) break e;
								d = T({}, d, f);
								break e;
							case 2: po = !0;
						}
					}
					f = s.callback, f !== null && (e.flags |= 64, p && (e.flags |= 8192), p = i.callbacks, p === null ? i.callbacks = [f] : p.push(f));
				} else p = {
					lane: f,
					tag: s.tag,
					payload: s.payload,
					callback: s.callback,
					next: null
				}, u === null ? (l = u = p, c = d) : u = u.next = p, o |= f;
				if (s = s.next, s === null) {
					if (s = i.shared.pending, s === null) break;
					p = s, s = p.next, p.next = null, i.lastBaseUpdate = p, i.shared.pending = null;
				}
			} while (1);
			u === null && (c = d), i.baseState = c, i.firstBaseUpdate = l, i.lastBaseUpdate = u, a === null && (i.shared.lanes = 0), od |= o, e.lanes = o, e.memoizedState = d;
		}
	}
	function Co(e, t) {
		if (typeof e != "function") throw Error(i(191, e));
		e.call(t);
	}
	function wo(e, t) {
		var n = e.callbacks;
		if (n !== null) for (e.callbacks = null, e = 0; e < n.length; e++) Co(n[e], t);
	}
	var To = be(null), Eo = be(0);
	function Do(e, t) {
		e = id, I(Eo, e), I(To, t), id = e | t.baseLanes;
	}
	function Oo() {
		I(Eo, id), I(To, To.current);
	}
	function ko() {
		id = Eo.current, xe(To), xe(Eo);
	}
	var Ao = be(null), jo = null;
	function Mo(e) {
		var t = e.alternate;
		I(Lo, Lo.current & 1), I(Ao, e), jo === null && (t === null || To.current !== null || t.memoizedState !== null) && (jo = e);
	}
	function No(e) {
		I(Lo, Lo.current), I(Ao, e), jo === null && (jo = e);
	}
	function Po(e) {
		e.tag === 22 ? (I(Lo, Lo.current), I(Ao, e), jo === null && (jo = e)) : Fo();
	}
	function Fo() {
		I(Lo, Lo.current), I(Ao, Ao.current);
	}
	function Io(e) {
		xe(Ao), jo === e && (jo = null), xe(Lo);
	}
	var Lo = be(0);
	function Ro(e, t) {
		I(Ao, Ao.current), I(Lo, t);
	}
	function zo(e) {
		xe(Lo), xe(Ao), jo === e && (jo = null);
	}
	function Bo(e) {
		for (var t = e; t !== null;) {
			if (t.tag === 13) {
				var n = t.memoizedState;
				if (n !== null && (n = n.dehydrated, n === null || om(n) || sm(n))) return t;
			} else if (t.tag === 19 && t.memoizedProps.revealOrder !== "independent") {
				if (t.flags & 128) return t;
			} else if (t.child !== null) {
				t.child.return = t, t = t.child;
				continue;
			}
			if (t === e) break;
			for (; t.sibling === null;) {
				if (t.return === null || t.return === e) return null;
				t = t.return;
			}
			t.sibling.return = t.return, t = t.sibling;
		}
		return null;
	}
	var Vo = 0, H = null, U = null, Ho = null, Uo = !1, Wo = !1, Go = !1, Ko = 0, qo = 0, Jo = null, Yo = 0;
	function Xo() {
		throw Error(i(321));
	}
	function Zo(e, t) {
		if (t === null) return !1;
		for (var n = 0; n < t.length && n < e.length; n++) if (!Vr(e[n], t[n])) return !1;
		return !0;
	}
	function Qo(e, t, n, r, i, a) {
		return Vo = a, H = t, t.memoizedState = null, t.updateQueue = null, t.lanes = 0, P.H = e === null || e.memoizedState === null ? hc : gc, Go = !1, a = n(r, i), Go = !1, Wo && (a = es(t, n, r, i)), $o(e), a;
	}
	function $o(e) {
		P.H = mc;
		var t = U !== null && U.next !== null;
		if (Vo = 0, Ho = U = H = null, Uo = !1, qo = 0, Jo = null, t) throw Error(i(300));
		e === null || Nc || (e = e.dependencies, e !== null && Sa(e) && (Nc = !0));
	}
	function es(e, t, n, r) {
		H = e;
		var a = 0;
		do {
			if (Wo && (Jo = null), qo = 0, Wo = !1, 25 <= a) throw Error(i(301));
			if (a += 1, Ho = U = null, e.updateQueue != null) {
				var o = e.updateQueue;
				o.lastEffect = null, o.events = null, o.stores = null, o.memoCache != null && (o.memoCache.index = 0);
			}
			P.H = _c, o = t(n, r);
		} while (Wo);
		return o;
	}
	function ts() {
		var e = P.H, t = e.useState()[0];
		return t = typeof t.then == "function" ? cs(t) : t, e = e.useState()[0], (U === null ? null : U.memoizedState) !== e && (H.flags |= 1024), t;
	}
	function ns() {
		var e = Ko !== 0;
		return Ko = 0, e;
	}
	function rs(e, t, n) {
		t.updateQueue = e.updateQueue, t.flags &= -2053, e.lanes &= ~n;
	}
	function is(e) {
		if (Uo) {
			for (e = e.memoizedState; e !== null;) {
				var t = e.queue;
				t !== null && (t.pending = null), e = e.next;
			}
			Uo = !1;
		}
		Vo = 0, Ho = U = H = null, Wo = !1, qo = Ko = 0, Jo = null;
	}
	function as() {
		var e = {
			memoizedState: null,
			baseState: null,
			baseQueue: null,
			queue: null,
			next: null
		};
		return Ho === null ? H.memoizedState = Ho = e : Ho = Ho.next = e, Ho;
	}
	function os() {
		if (U === null) {
			var e = H.alternate;
			e = e === null ? null : e.memoizedState;
		} else e = U.next;
		var t = Ho === null ? H.memoizedState : Ho.next;
		if (t !== null) Ho = t, U = e;
		else {
			if (e === null) throw H.alternate === null ? Error(i(467)) : Error(i(310));
			U = e, e = {
				memoizedState: U.memoizedState,
				baseState: U.baseState,
				baseQueue: U.baseQueue,
				queue: U.queue,
				next: null
			}, Ho === null ? H.memoizedState = Ho = e : Ho = Ho.next = e;
		}
		return Ho;
	}
	function ss() {
		return {
			lastEffect: null,
			events: null,
			stores: null,
			memoCache: null
		};
	}
	function cs(e) {
		var t = qo;
		return qo += 1, Jo === null && (Jo = []), e = $a(Jo, e, t), t = H, (Ho === null ? t.memoizedState : Ho.next) === null && (t = t.alternate, P.H = t === null || t.memoizedState === null ? hc : gc), e;
	}
	function ls(e) {
		if (typeof e == "object" && e) {
			if (typeof e.then == "function") return cs(e);
			if (e.$$typeof === fe) return;
			if (e.$$typeof === A) return wa(e);
		}
		throw Error(i(438, String(e)));
	}
	function us(e) {
		var t = null, n = H.updateQueue;
		if (n !== null && (t = n.memoCache), t == null) {
			var r = H.alternate;
			r !== null && (r = r.updateQueue, r !== null && (r = r.memoCache, r != null && (t = {
				data: r.data.map(function(e) {
					return e.slice();
				}),
				index: 0
			})));
		}
		if (t ??= {
			data: [],
			index: 0
		}, n === null && (n = ss(), H.updateQueue = n), n.memoCache = t, n = t.data[t.index], n === void 0) for (n = t.data[t.index] = Array(e), r = 0; r < e; r++) n[r] = ue;
		return t.index++, n;
	}
	function ds(e, t) {
		return typeof t == "function" ? t(e) : t;
	}
	function fs(e) {
		return ps(os(), U, e);
	}
	function ps(e, t, n) {
		var r = e.queue;
		if (r === null) throw Error(i(311));
		r.lastRenderedReducer = n;
		var a = e.baseQueue, o = r.pending;
		if (o !== null) {
			if (a !== null) {
				var s = a.next;
				a.next = o.next, o.next = s;
			}
			t.baseQueue = a = o, r.pending = null;
		}
		if (o = e.baseState, a === null) e.memoizedState = o;
		else {
			t = a.next;
			var c = s = null, l = null, u = t, d = !1;
			do {
				var f = u.lane & -536870913;
				if (f === u.lane ? (Vo & f) === f : (Y & f) === f) {
					var p = u.revertLane;
					if (p === 0) l !== null && (l = l.next = {
						lane: 0,
						revertLane: 0,
						gesture: null,
						action: u.action,
						hasEagerState: u.hasEagerState,
						eagerState: u.eagerState,
						next: null
					}), f === Ra && (d = !0);
					else if ((Vo & p) === p) {
						u = u.next, p === Ra && (d = !0);
						continue;
					} else f = {
						lane: 0,
						revertLane: u.revertLane,
						gesture: null,
						action: u.action,
						hasEagerState: u.hasEagerState,
						eagerState: u.eagerState,
						next: null
					}, l === null ? (c = l = f, s = o) : l = l.next = f, H.lanes |= p, od |= p;
					f = u.action, Go && n(o, f), o = u.hasEagerState ? u.eagerState : n(o, f);
				} else p = {
					lane: f,
					revertLane: u.revertLane,
					gesture: u.gesture,
					action: u.action,
					hasEagerState: u.hasEagerState,
					eagerState: u.eagerState,
					next: null
				}, l === null ? (c = l = p, s = o) : l = l.next = p, H.lanes |= f, od |= f;
				u = u.next;
			} while (u !== null && u !== t);
			if (l === null ? s = o : l.next = c, !Vr(o, e.memoizedState) && (Nc = !0, d && (n = za, n !== null))) throw n;
			e.memoizedState = o, e.baseState = s, e.baseQueue = l, r.lastRenderedState = o;
		}
		return a === null && (r.lanes = 0), [e.memoizedState, r.dispatch];
	}
	function ms(e) {
		var t = os(), n = t.queue;
		if (n === null) throw Error(i(311));
		n.lastRenderedReducer = e;
		var r = n.dispatch, a = n.pending, o = t.memoizedState;
		if (a !== null) {
			n.pending = null;
			var s = a = a.next;
			do
				o = e(o, s.action), s = s.next;
			while (s !== a);
			Vr(o, t.memoizedState) || (Nc = !0), t.memoizedState = o, t.baseQueue === null && (t.baseState = o), n.lastRenderedState = o;
		}
		return [o, r];
	}
	function hs(e, t, n) {
		var r = H, a = os(), o = V;
		if (o) {
			if (n === void 0) throw Error(i(407));
			n = n();
		} else n = t();
		var s = !Vr((U || a).memoizedState, n);
		if (s && (a.memoizedState = n, Nc = !0), a = a.queue, Bs(vs.bind(null, r, a, e), [e]), e = a.getSnapshot !== t || s || Ho !== null && !!(Ho.memoizedState.tag & 1), Fs(e ? 9 : 8, { destroy: void 0 }, _s.bind(null, r, a, n, t), null), e) {
			if (r.flags |= 2048, q === null) throw Error(i(349));
			o || Vo & 127 || gs(r, t, n);
		}
		return n;
	}
	function gs(e, t, n) {
		e.flags |= 16384, e = {
			getSnapshot: t,
			value: n
		}, t = H.updateQueue, t === null ? (t = ss(), H.updateQueue = t, t.stores = [e]) : (n = t.stores, n === null ? t.stores = [e] : n.push(e));
	}
	function _s(e, t, n, r) {
		t.value = n, t.getSnapshot = r, ys(t) && bs(e);
	}
	function vs(e, t, n) {
		return n(function() {
			ys(t) && bs(e);
		});
	}
	function ys(e) {
		var t = e.getSnapshot;
		e = e.value;
		try {
			var n = t();
			return !Vr(e, n);
		} catch {
			return !0;
		}
	}
	function bs(e) {
		var t = Di(e, 2);
		t !== null && Pd(t, e, 2);
	}
	function xs(e) {
		var t = as();
		if (typeof e == "function") {
			var n = e;
			if (e = n(), Go) {
				$e(!0);
				try {
					n();
				} finally {
					$e(!1);
				}
			}
		}
		return t.memoizedState = t.baseState = e, t.queue = {
			pending: null,
			lanes: 0,
			dispatch: null,
			lastRenderedReducer: ds,
			lastRenderedState: e
		}, t;
	}
	function Ss(e, t, n, r) {
		return e.baseState = n, ps(e, U, typeof r == "function" ? r : ds);
	}
	function Cs(e, t, n, r, a) {
		if (dc(e)) throw Error(i(485));
		if (e = t.action, e !== null) {
			var o = {
				payload: a,
				action: e,
				next: null,
				isTransition: !0,
				status: "pending",
				value: null,
				reason: null,
				listeners: [],
				then: function(e) {
					o.listeners.push(e);
				}
			};
			P.T === null ? o.isTransition = !1 : n(!0), r(o), n = t.pending, n === null ? (o.next = t.pending = o, ws(t, o)) : (o.next = n.next, t.pending = n.next = o);
		}
	}
	function ws(e, t) {
		var n = t.action, r = t.payload, i = e.state;
		if (t.isTransition) {
			var a = P.T, o = {};
			o.types = a === null ? null : a.types, P.T = o;
			try {
				var s = n(i, r), c = P.S;
				c !== null && c(o, s), Ts(e, t, s);
			} catch (n) {
				Ds(e, t, n);
			} finally {
				a !== null && o.types !== null && (a.types = o.types), P.T = a;
			}
		} else try {
			a = n(i, r), Ts(e, t, a);
		} catch (n) {
			Ds(e, t, n);
		}
	}
	function Ts(e, t, n) {
		typeof n == "object" && n && typeof n.then == "function" ? n.then(function(n) {
			Es(e, t, n);
		}, function(n) {
			return Ds(e, t, n);
		}) : Es(e, t, n);
	}
	function Es(e, t, n) {
		t.status = "fulfilled", t.value = n, Os(t), e.state = n, t = e.pending, t !== null && (n = t.next, n === t ? e.pending = null : (n = n.next, t.next = n, ws(e, n)));
	}
	function Ds(e, t, n) {
		var r = e.pending;
		if (e.pending = null, r !== null) {
			r = r.next;
			do
				t.status = "rejected", t.reason = n, Os(t), t = t.next;
			while (t !== r);
		}
		e.action = null;
	}
	function Os(e) {
		e = e.listeners;
		for (var t = 0; t < e.length; t++) (0, e[t])();
	}
	function ks(e, t) {
		return t;
	}
	function As(e, t) {
		if (V) {
			var n = q.formState;
			if (n !== null) {
				e: {
					var r = H;
					if (V) {
						if (B) {
							t: {
								for (var i = B, a = aa; i.nodeType !== 8;) if (!a || (i = lm(i.nextSibling), i === null)) {
									i = null;
									break t;
								}
								a = i.data, i = a === "F!" || a === "F" ? i : null;
							}
							if (i) {
								B = lm(i.nextSibling), r = i.data === "F!";
								break e;
							}
						}
						sa(r);
					}
					r = !1;
				}
				r && (t = n[0]);
			}
		}
		return n = as(), n.memoizedState = n.baseState = t, r = {
			pending: null,
			lanes: 0,
			dispatch: null,
			lastRenderedReducer: ks,
			lastRenderedState: t
		}, n.queue = r, n = cc.bind(null, H, r), r.dispatch = n, r = xs(!1), a = uc.bind(null, H, !1, r.queue), r = as(), i = {
			state: t,
			dispatch: null,
			action: e,
			pending: null
		}, r.queue = i, n = Cs.bind(null, H, i, a, n), i.dispatch = n, r.memoizedState = e, [
			t,
			n,
			!1
		];
	}
	function js(e) {
		return Ms(os(), U, e);
	}
	function Ms(e, t, n) {
		if (t = ps(e, t, ks)[0], e = fs(ds)[0], typeof t == "object" && t && typeof t.then == "function") try {
			var r = cs(t);
		} catch (e) {
			throw e === Ja ? Xa : e;
		}
		else r = t;
		t = os();
		var i = t.queue, a = i.dispatch;
		return n !== t.memoizedState && (H.flags |= 2048, Fs(9, { destroy: void 0 }, Ns.bind(null, i, n), null)), [
			r,
			a,
			e
		];
	}
	function Ns(e, t) {
		e.action = t;
	}
	function Ps(e) {
		var t = os(), n = U;
		if (n !== null) return Ms(t, n, e);
		os(), t = t.memoizedState, n = os();
		var r = n.queue.dispatch;
		return n.memoizedState = e, [
			t,
			r,
			!1
		];
	}
	function Fs(e, t, n, r) {
		return e = {
			tag: e,
			create: n,
			deps: r,
			inst: t,
			next: null
		}, t = H.updateQueue, t === null && (t = ss(), H.updateQueue = t), n = t.lastEffect, n === null ? t.lastEffect = e.next = e : (r = n.next, n.next = e, e.next = r, t.lastEffect = e), e;
	}
	function Is() {
		return os().memoizedState;
	}
	function Ls(e, t, n, r) {
		var i = as();
		H.flags |= e, i.memoizedState = Fs(1 | t, { destroy: void 0 }, n, r === void 0 ? null : r);
	}
	function Rs(e, t, n, r) {
		var i = os();
		r = r === void 0 ? null : r;
		var a = i.memoizedState.inst;
		U !== null && r !== null && Zo(r, U.memoizedState.deps) ? i.memoizedState = Fs(t, a, n, r) : (H.flags |= e, i.memoizedState = Fs(1 | t, a, n, r));
	}
	function zs(e, t) {
		Ls(8390656, 8, e, t);
	}
	function Bs(e, t) {
		Rs(2048, 8, e, t);
	}
	function Vs(e) {
		H.flags |= 4;
		var t = H.updateQueue;
		if (t === null) t = ss(), H.updateQueue = t, t.events = [e];
		else {
			var n = t.events;
			n === null ? t.events = [e] : n.push(e);
		}
	}
	function Hs(e) {
		var t = os().memoizedState;
		return Vs({
			ref: t,
			nextImpl: e
		}), function() {
			if (K & 2) throw Error(i(440));
			return t.impl.apply(void 0, arguments);
		};
	}
	function Us(e, t) {
		return Rs(4, 2, e, t);
	}
	function Ws(e, t) {
		return Rs(4, 4, e, t);
	}
	function Gs(e, t) {
		if (typeof t == "function") {
			e = e();
			var n = t(e);
			return function() {
				typeof n == "function" ? n() : t(null);
			};
		}
		if (t != null) return e = e(), t.current = e, function() {
			t.current = null;
		};
	}
	function Ks(e, t, n) {
		n = n == null ? null : n.concat([e]), Rs(4, 4, Gs.bind(null, t, e), n);
	}
	function qs() {}
	function Js(e, t) {
		var n = os();
		t = t === void 0 ? null : t;
		var r = n.memoizedState;
		return t !== null && Zo(t, r[1]) ? r[0] : (n.memoizedState = [e, t], e);
	}
	function Ys(e, t) {
		var n = os();
		t = t === void 0 ? null : t;
		var r = n.memoizedState;
		if (t !== null && Zo(t, r[1])) return r[0];
		if (r = e(), Go) {
			$e(!0);
			try {
				e();
			} finally {
				$e(!1);
			}
		}
		return n.memoizedState = [r, t], r;
	}
	function Xs(e, t, n) {
		return n === void 0 || Vo & 0x40000000 && !(Y & 261930) ? e.memoizedState = t : (e.memoizedState = n, e = Md(), H.lanes |= e, od |= e, n);
	}
	function Zs(e, t, n, r) {
		return Vr(n, t) ? n : To.current === null ? !(Vo & 106) || Vo & 0x40000000 && !(Y & 261930) ? (Nc = !0, e.memoizedState = n) : (e = Md(), H.lanes |= e, od |= e, t) : (e = Xs(e, n, r), Vr(e, t) || (Nc = !0), e);
	}
	function Qs(e, t, n, r, i) {
		var a = F.p;
		F.p = a !== 0 && 8 > a ? a : 8;
		var o = P.T, s = {};
		s.types = o === null ? null : o.types, P.T = s, uc(e, !1, t, n);
		try {
			var c = i(), l = P.S;
			l !== null && l(s, c), typeof c == "object" && c && typeof c.then == "function" ? lc(e, t, Ha(c, r), jd(e)) : lc(e, t, r, jd(e));
		} catch (n) {
			lc(e, t, {
				then: function() {},
				status: "rejected",
				reason: n
			}, jd());
		} finally {
			F.p = a, o !== null && s.types !== null && (o.types = s.types), P.T = o;
		}
	}
	function $s() {}
	function ec(e, t, n, r) {
		if (e.tag !== 5) throw Error(i(476));
		Qs(e, tc(e).queue, t, _e, n === null ? $s : function() {
			return nc(e), n(r);
		});
	}
	function tc(e) {
		var t = e.memoizedState;
		if (t !== null) return t;
		t = {
			memoizedState: _e,
			baseState: _e,
			baseQueue: null,
			queue: {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: ds,
				lastRenderedState: _e
			},
			next: null
		};
		var n = {};
		return t.next = {
			memoizedState: n,
			baseState: n,
			baseQueue: null,
			queue: {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: ds,
				lastRenderedState: n
			},
			next: null
		}, e.memoizedState = t, e = e.alternate, e !== null && (e.memoizedState = t), t;
	}
	function nc(e) {
		var t = tc(e);
		t.next === null && (t = e.alternate.memoizedState), lc(e, t.next.queue, {}, jd());
	}
	function rc() {
		return wa(sh);
	}
	function ic() {
		return os().memoizedState;
	}
	function ac() {
		return os().memoizedState;
	}
	function oc(e) {
		for (var t = e.return; t !== null;) {
			switch (t.tag) {
				case 24:
				case 3:
					var n = jd();
					e = go(n);
					var r = _o(t, e, n);
					r !== null && (Pd(r, t, n), vo(r, t, n)), t = { cache: ja() }, e.payload = t;
					return;
			}
			t = t.return;
		}
	}
	function sc(e, t, n) {
		var r = jd();
		n = {
			lane: r,
			revertLane: 0,
			gesture: null,
			action: n,
			hasEagerState: !1,
			eagerState: null,
			next: null
		}, dc(e) ? fc(t, n) : (n = Ei(e, t, n, r), n !== null && (Pd(n, e, r), pc(n, t, r)));
	}
	function cc(e, t, n) {
		lc(e, t, n, jd());
	}
	function lc(e, t, n, r) {
		var i = {
			lane: r,
			revertLane: 0,
			gesture: null,
			action: n,
			hasEagerState: !1,
			eagerState: null,
			next: null
		};
		if (dc(e)) fc(t, i);
		else {
			var a = e.alternate;
			if (e.lanes === 0 && (a === null || a.lanes === 0) && (a = t.lastRenderedReducer, a !== null)) try {
				var o = t.lastRenderedState, s = a(o, n);
				if (i.hasEagerState = !0, i.eagerState = s, Vr(s, o)) return Ti(e, t, i, 0), q === null && wi(), !1;
			} catch {}
			if (n = Ei(e, t, i, r), n !== null) return Pd(n, e, r), pc(n, t, r), !0;
		}
		return !1;
	}
	function uc(e, t, n, r) {
		if (r = {
			lane: 2,
			revertLane: Pf(),
			gesture: null,
			action: r,
			hasEagerState: !1,
			eagerState: null,
			next: null
		}, dc(e)) {
			if (t) throw Error(i(479));
		} else t = Ei(e, n, r, 2), t !== null && Pd(t, e, 2);
	}
	function dc(e) {
		var t = e.alternate;
		return e === H || t !== null && t === H;
	}
	function fc(e, t) {
		Wo = Uo = !0;
		var n = e.pending;
		n === null ? t.next = t : (t.next = n.next, n.next = t), e.pending = t;
	}
	function pc(e, t, n) {
		if (n & 4194048) {
			var r = t.lanes;
			r &= e.pendingLanes, n |= r, t.lanes = n, _t(e, n);
		}
	}
	var mc = {
		readContext: wa,
		use: ls,
		useCallback: Xo,
		useContext: Xo,
		useEffect: Xo,
		useImperativeHandle: Xo,
		useLayoutEffect: Xo,
		useInsertionEffect: Xo,
		useMemo: Xo,
		useReducer: Xo,
		useRef: Xo,
		useState: Xo,
		useDebugValue: Xo,
		useDeferredValue: Xo,
		useTransition: Xo,
		useSyncExternalStore: Xo,
		useId: Xo,
		useHostTransitionStatus: Xo,
		useFormState: Xo,
		useActionState: Xo,
		useOptimistic: Xo,
		useMemoCache: Xo,
		useCacheRefresh: Xo,
		useEffectEvent: Xo
	}, hc = {
		readContext: wa,
		use: ls,
		useCallback: function(e, t) {
			return as().memoizedState = [e, t === void 0 ? null : t], e;
		},
		useContext: wa,
		useEffect: zs,
		useImperativeHandle: function(e, t, n) {
			n = n == null ? null : n.concat([e]), Ls(4194308, 4, Gs.bind(null, t, e), n);
		},
		useLayoutEffect: function(e, t) {
			return Ls(4194308, 4, e, t);
		},
		useInsertionEffect: function(e, t) {
			Ls(4, 2, e, t);
		},
		useMemo: function(e, t) {
			var n = as();
			t = t === void 0 ? null : t;
			var r = e();
			if (Go) {
				$e(!0);
				try {
					e();
				} finally {
					$e(!1);
				}
			}
			return n.memoizedState = [r, t], r;
		},
		useReducer: function(e, t, n) {
			var r = as();
			if (n !== void 0) {
				var i = n(t);
				if (Go) {
					$e(!0);
					try {
						n(t);
					} finally {
						$e(!1);
					}
				}
			} else i = t;
			return r.memoizedState = r.baseState = i, e = {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: e,
				lastRenderedState: i
			}, r.queue = e, e = e.dispatch = sc.bind(null, H, e), [r.memoizedState, e];
		},
		useRef: function(e) {
			var t = as();
			return e = { current: e }, t.memoizedState = e;
		},
		useState: function(e) {
			e = xs(e);
			var t = e.queue, n = cc.bind(null, H, t);
			return t.dispatch = n, [e.memoizedState, n];
		},
		useDebugValue: qs,
		useDeferredValue: function(e, t) {
			return Xs(as(), e, t);
		},
		useTransition: function() {
			var e = xs(!1);
			return e = Qs.bind(null, H, e.queue, !0, !1), as().memoizedState = e, [!1, e];
		},
		useSyncExternalStore: function(e, t, n) {
			var r = H, a = as();
			if (V) {
				if (n === void 0) throw Error(i(407));
				n = n();
			} else {
				if (n = t(), q === null) throw Error(i(349));
				Y & 127 || gs(r, t, n);
			}
			a.memoizedState = n;
			var o = {
				value: n,
				getSnapshot: t
			};
			return a.queue = o, zs(vs.bind(null, r, o, e), [e]), r.flags |= 2048, Fs(9, { destroy: void 0 }, _s.bind(null, r, o, n, t), null), n;
		},
		useId: function() {
			var e = as(), t = q.identifierPrefix;
			if (V) {
				var n = Zi, r = Xi;
				n = (r & ~(1 << 32 - et(r) - 1)).toString(32) + n, t = "_" + t + "R_" + n, n = Ko++, 0 < n && (t += "H" + n.toString(32)), t += "_";
			} else n = Yo++, t = "_" + t + "r_" + n.toString(32) + "_";
			return e.memoizedState = t;
		},
		useHostTransitionStatus: rc,
		useFormState: As,
		useActionState: As,
		useOptimistic: function(e) {
			var t = as();
			t.memoizedState = t.baseState = e;
			var n = {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: null,
				lastRenderedState: null
			};
			return t.queue = n, t = uc.bind(null, H, !0, n), n.dispatch = t, [e, t];
		},
		useMemoCache: us,
		useCacheRefresh: function() {
			return as().memoizedState = oc.bind(null, H);
		},
		useEffectEvent: function(e) {
			var t = as(), n = { impl: e };
			return t.memoizedState = n, function() {
				if (K & 2) throw Error(i(440));
				return n.impl.apply(void 0, arguments);
			};
		}
	}, gc = {
		readContext: wa,
		use: ls,
		useCallback: Js,
		useContext: wa,
		useEffect: Bs,
		useImperativeHandle: Ks,
		useInsertionEffect: Us,
		useLayoutEffect: Ws,
		useMemo: Ys,
		useReducer: fs,
		useRef: Is,
		useState: function() {
			return fs(ds);
		},
		useDebugValue: qs,
		useDeferredValue: function(e, t) {
			return Zs(os(), U.memoizedState, e, t);
		},
		useTransition: function() {
			var e = fs(ds)[0], t = os().memoizedState;
			return [typeof e == "boolean" ? e : cs(e), t];
		},
		useSyncExternalStore: hs,
		useId: ic,
		useHostTransitionStatus: rc,
		useFormState: js,
		useActionState: js,
		useOptimistic: function(e, t) {
			return Ss(os(), U, e, t);
		},
		useMemoCache: us,
		useCacheRefresh: ac,
		useEffectEvent: Hs
	}, _c = {
		readContext: wa,
		use: ls,
		useCallback: Js,
		useContext: wa,
		useEffect: Bs,
		useImperativeHandle: Ks,
		useInsertionEffect: Us,
		useLayoutEffect: Ws,
		useMemo: Ys,
		useReducer: ms,
		useRef: Is,
		useState: function() {
			return ms(ds);
		},
		useDebugValue: qs,
		useDeferredValue: function(e, t) {
			var n = os();
			return U === null ? Xs(n, e, t) : Zs(n, U.memoizedState, e, t);
		},
		useTransition: function() {
			var e = ms(ds)[0], t = os().memoizedState;
			return [typeof e == "boolean" ? e : cs(e), t];
		},
		useSyncExternalStore: hs,
		useId: ic,
		useHostTransitionStatus: rc,
		useFormState: Ps,
		useActionState: Ps,
		useOptimistic: function(e, t) {
			var n = os();
			return U === null ? (n.baseState = e, [e, n.queue.dispatch]) : Ss(n, U, e, t);
		},
		useMemoCache: us,
		useCacheRefresh: ac,
		useEffectEvent: Hs
	};
	function vc(e, t, n, r) {
		t = e.memoizedState, n = n(r, t), n = n == null ? t : T({}, t, n), e.memoizedState = n, e.lanes === 0 && (e.updateQueue.baseState = n);
	}
	var yc = {
		enqueueSetState: function(e, t, n) {
			e = e._reactInternals;
			var r = jd(), i = go(r);
			i.payload = t, n != null && (i.callback = n), t = _o(e, i, r), t !== null && (Pd(t, e, r), vo(t, e, r));
		},
		enqueueReplaceState: function(e, t, n) {
			e = e._reactInternals;
			var r = jd(), i = go(r);
			i.tag = 1, i.payload = t, n != null && (i.callback = n), t = _o(e, i, r), t !== null && (Pd(t, e, r), vo(t, e, r));
		},
		enqueueForceUpdate: function(e, t) {
			e = e._reactInternals;
			var n = jd(), r = go(n);
			r.tag = 2, t != null && (r.callback = t), t = _o(e, r, n), t !== null && (Pd(t, e, n), vo(t, e, n));
		}
	};
	function bc(e, t, n, r, i, a, o) {
		return e = e.stateNode, typeof e.shouldComponentUpdate == "function" ? e.shouldComponentUpdate(r, a, o) : t.prototype && t.prototype.isPureReactComponent ? !Hr(n, r) || !Hr(i, a) : !0;
	}
	function xc(e, t, n, r) {
		e = t.state, typeof t.componentWillReceiveProps == "function" && t.componentWillReceiveProps(n, r), typeof t.UNSAFE_componentWillReceiveProps == "function" && t.UNSAFE_componentWillReceiveProps(n, r), t.state !== e && yc.enqueueReplaceState(t, t.state, null);
	}
	function Sc(e, t) {
		var n = t;
		if ("ref" in t) for (var r in n = {}, t) r !== "ref" && (n[r] = t[r]);
		if (e = e.defaultProps) for (var i in n === t && (n = T({}, n)), e) n[i] === void 0 && (n[i] = e[i]);
		return n;
	}
	function Cc(e) {
		bi(e);
	}
	function wc(e) {
		console.error(e);
	}
	function Tc(e) {
		bi(e);
	}
	function Ec(e, t) {
		try {
			(0, e.onUncaughtError)(t.value, { componentStack: t.stack });
		} catch (e) {
			setTimeout(function() {
				throw e;
			});
		}
	}
	function Dc(e, t, n) {
		try {
			(0, e.onCaughtError)(n.value, {
				componentStack: n.stack,
				errorBoundary: t.tag === 1 ? t.stateNode : null
			});
		} catch (e) {
			setTimeout(function() {
				throw e;
			});
		}
	}
	function Oc(e, t, n) {
		return n = go(n), n.tag = 3, n.payload = { element: null }, n.callback = function() {
			Ec(e, t);
		}, n;
	}
	function kc(e) {
		return e = go(e), e.tag = 3, e;
	}
	function Ac(e, t, n, r) {
		var i = n.type.getDerivedStateFromError;
		if (typeof i == "function") {
			var a = r.value;
			e.payload = function() {
				return i(a);
			}, e.callback = function() {
				Dc(t, n, r);
			};
		}
		var o = n.stateNode;
		o !== null && typeof o.componentDidCatch == "function" && (e.callback = function() {
			Dc(t, n, r), typeof i != "function" && (vd === null ? vd = /* @__PURE__ */ new Set([this]) : vd.add(this));
			var e = r.stack;
			this.componentDidCatch(r.value, { componentStack: e === null ? "" : e });
		});
	}
	function jc(e, t, n, r, a) {
		if (n.flags |= 32768, typeof r == "object" && r && typeof r.then == "function") {
			if (t = n.alternate, t !== null && xa(t, n, a, !0), n = Ao.current, n !== null) {
				switch (n.tag) {
					case 31:
					case 13:
					case 19: return jo === null ? Kd() : n.alternate === null && ad === 0 && (ad = 3), n.flags &= -257, n.flags |= 65536, n.lanes = a, r === Za ? n.flags |= 16384 : (t = n.updateQueue, t === null ? n.updateQueue = /* @__PURE__ */ new Set([r]) : t.add(r), mf(e, r, a)), !1;
					case 22: return n.flags |= 65536, r === Za ? n.flags |= 16384 : (t = n.updateQueue, t === null ? (t = {
						transitions: null,
						markerInstances: null,
						retryQueue: /* @__PURE__ */ new Set([r])
					}, n.updateQueue = t) : (n = t.retryQueue, n === null ? t.retryQueue = /* @__PURE__ */ new Set([r]) : n.add(r)), mf(e, r, a)), !1;
				}
				throw Error(i(435, n.tag));
			}
			return mf(e, r, a), Kd(), !1;
		}
		if (V) return t = Ao.current, t === null ? (r !== oa && (t = Error(i(423), { cause: r }), pa(Hi(t, n))), e = e.current.alternate, e.flags |= 65536, a &= -a, e.lanes |= a, r = Hi(r, n), a = Oc(e.stateNode, r, a), yo(e, a), ad !== 4 && (ad = 2)) : (!(t.flags & 65536) && (t.flags |= 256), t.flags |= 65536, t.lanes = a, r !== oa && (e = Error(i(422), { cause: r }), pa(Hi(e, n)))), !1;
		var o = Error(i(520), { cause: r });
		if (o = Hi(o, n), dd === null ? dd = [o] : dd.push(o), ad !== 4 && (ad = 2), t === null) return !0;
		r = Hi(r, n), n = t;
		do {
			switch (n.tag) {
				case 3: return n.flags |= 65536, e = a & -a, n.lanes |= e, e = Oc(n.stateNode, r, e), yo(n, e), !1;
				case 1:
					if (t = n.type, o = n.stateNode, !(n.flags & 128) && (typeof t.getDerivedStateFromError == "function" || o !== null && typeof o.componentDidCatch == "function" && (vd === null || !vd.has(o)))) return n.flags |= 65536, a &= -a, n.lanes |= a, a = kc(a), Ac(a, e, n, r), yo(n, a), !1;
					break;
				case 22: if (n.memoizedState !== null) return n.flags |= 65536, !1;
			}
			n = n.return;
		} while (n !== null);
		return !1;
	}
	var Mc = Error(i(461)), Nc = !1;
	function Pc(e, t, n, r) {
		t.child = e === null ? fo(t, null, n, r) : uo(t, e.child, n, r);
	}
	function Fc(e, t, n, r, i) {
		n = n.render;
		var a = t.ref;
		if ("ref" in r) {
			var o = {};
			for (var s in r) s !== "ref" && (o[s] = r[s]);
		} else o = r;
		return Ca(t), r = Qo(e, t, n, o, a, i), s = ns(), e !== null && !Nc ? (rs(e, t, i), ll(e, t, i)) : (V && s && ea(t), t.flags |= 1, Pc(e, t, r, i), t.child);
	}
	function Ic(e, t, n, r, i) {
		if (e === null) {
			var a = n.type;
			return typeof a == "function" && !Ni(a) && a.defaultProps === void 0 && n.compare === null ? (t.tag = 15, t.type = a, Lc(e, t, a, r, i)) : (e = Ii(n.type, null, r, t, t.mode, i), e.ref = t.ref, e.return = t, t.child = e);
		}
		if (a = e.child, !ul(e, i)) {
			var o = a.memoizedProps;
			if (n = n.compare, n = n === null ? Hr : n, n(o, r) && e.ref === t.ref) return ll(e, t, i);
		}
		return t.flags |= 1, e = Pi(a, r), e.ref = t.ref, e.return = t, t.child = e;
	}
	function Lc(e, t, n, r, i) {
		if (e !== null) {
			var a = e.memoizedProps;
			if (Hr(a, r) && e.ref === t.ref) {
				if (Nc = !1, t.pendingProps = r = a, ul(e, i)) e.flags & 131072 && (Nc = !0);
				else return t.lanes = e.lanes, ll(e, t, i);
			}
		}
		return Gc(e, t, n, r, i);
	}
	function Rc(e, t, n, r) {
		var i = r.children, a = e === null ? null : e.memoizedState;
		if (e === null && t.stateNode === null && (t.stateNode = {
			_visibility: 1,
			_pendingMarkers: null,
			_retryCache: null,
			_transitions: null
		}), r.mode === "hidden") {
			if (t.flags & 128) {
				if (a = a === null ? n : a.baseLanes | n, e !== null) {
					for (r = t.child = e.child, i = 0; r !== null;) i = i | r.lanes | r.childLanes, r = r.sibling;
					r = i & ~a;
				} else r = 0, t.child = null;
				return Bc(e, t, a, n, r);
			}
			if (n & 536870912) t.memoizedState = {
				baseLanes: 0,
				cachePool: null
			}, e !== null && Ka(t, a === null ? null : a.cachePool), a === null ? Oo() : Do(t, a), Po(t);
			else return r = t.lanes = 536870912, Bc(e, t, a === null ? n : a.baseLanes | n, n, r);
		} else a === null ? (e !== null && Ka(t, null), Oo(), Fo()) : (Ka(t, a.cachePool), Do(t, a), Fo(), t.memoizedState = null);
		return Pc(e, t, i, n), t.child;
	}
	function zc(e, t) {
		return e !== null && e.tag === 22 || t.stateNode !== null || (t.stateNode = {
			_visibility: 1,
			_pendingMarkers: null,
			_retryCache: null,
			_transitions: null
		}), t.sibling;
	}
	function Bc(e, t, n, r, i) {
		var a = Ga();
		return a = a === null ? null : {
			parent: Aa._currentValue,
			pool: a
		}, t.memoizedState = {
			baseLanes: n,
			cachePool: a
		}, e !== null && Ka(t, null), Oo(), Po(t), e !== null && xa(e, t, r, !0), t.childLanes = i, null;
	}
	function Vc(e, t) {
		return t = el({
			mode: t.mode,
			children: t.children
		}, e.mode), t.ref = e.ref, e.child = t, t.return = e, t;
	}
	function Hc(e, t, n) {
		return uo(t, e.child, null, n), e = Vc(t, t.pendingProps), e.flags |= 2, Io(t), t.memoizedState = null, e;
	}
	function Uc(e, t, n) {
		var r = t.pendingProps, a = !!(t.flags & 128);
		if (t.flags &= -129, e === null) {
			if (V) {
				if (r.mode === "hidden") return e = Vc(t, r), t.lanes = 536870912, e.memoizedState = {
					baseLanes: 0,
					cachePool: null
				}, zc(null, e);
				if (No(t), (e = B) ? (e = am(e, aa), e = e !== null && e.data === "&" ? e : null, e !== null && (t.memoizedState = {
					dehydrated: e,
					treeContext: Yi === null ? null : {
						id: Xi,
						overflow: Zi
					},
					retryLane: 536870912,
					hydrationErrors: null
				}, n = zi(e), n.return = t, t.child = n, ra = t, B = null)) : e = null, e === null) throw sa(t);
				return t.lanes = 536870912, null;
			}
			return Vc(t, r);
		}
		var o = e.memoizedState;
		if (o !== null) {
			var s = o.dehydrated;
			if (No(t), a) {
				if (t.flags & 256) t.flags &= -257, t = Hc(e, t, n);
				else if (t.memoizedState !== null) t.child = e.child, t.flags |= 128, t = null;
				else throw Error(i(558));
			} else if (Nc || xa(e, t, n, !1), a = (n & e.childLanes) !== 0, Nc || a) {
				if (To.current === null) {
					if (r = q, r !== null && (s = vt(r, n), s !== 0 && s !== o.retryLane)) throw o.retryLane = s, Di(e, s), Pd(r, e, s), Mc;
					Kd();
				}
				t = Hc(e, t, n);
			} else e = o.treeContext, B = lm(s.nextSibling), ra = t, V = !0, ia = null, aa = !1, e !== null && na(t, e), t = Vc(t, r), t.flags |= 0x8001000;
			return t;
		}
		return e = Pi(e.child, {
			mode: r.mode,
			children: r.children
		}), e.ref = t.ref, t.child = e, e.return = t, e;
	}
	function Wc(e, t) {
		var n = t.ref;
		if (n === null) e !== null && e.ref !== null && (t.flags |= 4194816);
		else {
			if (typeof n != "function" && typeof n != "object") throw Error(i(284));
			(e === null || e.ref !== n) && (t.flags |= 4194816);
		}
	}
	function Gc(e, t, n, r, i) {
		return Ca(t), n = Qo(e, t, n, r, void 0, i), r = ns(), e !== null && !Nc ? (rs(e, t, i), ll(e, t, i)) : (V && r && ea(t), t.flags |= 1, Pc(e, t, n, i), t.child);
	}
	function Kc(e, t, n, r, i, a) {
		return Ca(t), t.updateQueue = null, n = es(t, r, n, i), $o(e), r = ns(), e !== null && !Nc ? (rs(e, t, a), ll(e, t, a)) : (V && r && ea(t), t.flags |= 1, Pc(e, t, n, a), t.child);
	}
	function qc(e, t, n, r, i) {
		if (Ca(t), t.stateNode === null) {
			var a = Ai, o = n.contextType;
			typeof o == "object" && o && (a = wa(o)), a = new n(r, a), t.memoizedState = a.state !== null && a.state !== void 0 ? a.state : null, a.updater = yc, t.stateNode = a, a._reactInternals = t, a = t.stateNode, a.props = r, a.state = t.memoizedState, a.refs = {}, mo(t), o = n.contextType, a.context = typeof o == "object" && o ? wa(o) : Ai, a.state = t.memoizedState, o = n.getDerivedStateFromProps, typeof o == "function" && (vc(t, n, o, r), a.state = t.memoizedState), typeof n.getDerivedStateFromProps == "function" || typeof a.getSnapshotBeforeUpdate == "function" || typeof a.UNSAFE_componentWillMount != "function" && typeof a.componentWillMount != "function" || (o = a.state, typeof a.componentWillMount == "function" && a.componentWillMount(), typeof a.UNSAFE_componentWillMount == "function" && a.UNSAFE_componentWillMount(), o !== a.state && yc.enqueueReplaceState(a, a.state, null), So(t, r, a, i), xo(), a.state = t.memoizedState), typeof a.componentDidMount == "function" && (t.flags |= 4194308), r = !0;
		} else if (e === null) {
			a = t.stateNode;
			var s = t.memoizedProps, c = Sc(n, s);
			a.props = c;
			var l = a.context, u = n.contextType;
			o = Ai, typeof u == "object" && u && (o = wa(u));
			var d = n.getDerivedStateFromProps;
			u = typeof d == "function" || typeof a.getSnapshotBeforeUpdate == "function", s = t.pendingProps !== s, u || typeof a.UNSAFE_componentWillReceiveProps != "function" && typeof a.componentWillReceiveProps != "function" || (s || l !== o) && xc(t, a, r, o), po = !1;
			var f = t.memoizedState;
			a.state = f, So(t, r, a, i), xo(), l = t.memoizedState, s || f !== l || po ? (typeof d == "function" && (vc(t, n, d, r), l = t.memoizedState), (c = po || bc(t, n, c, r, f, l, o)) ? (u || typeof a.UNSAFE_componentWillMount != "function" && typeof a.componentWillMount != "function" || (typeof a.componentWillMount == "function" && a.componentWillMount(), typeof a.UNSAFE_componentWillMount == "function" && a.UNSAFE_componentWillMount()), typeof a.componentDidMount == "function" && (t.flags |= 4194308)) : (typeof a.componentDidMount == "function" && (t.flags |= 4194308), t.memoizedProps = r, t.memoizedState = l), a.props = r, a.state = l, a.context = o, r = c) : (typeof a.componentDidMount == "function" && (t.flags |= 4194308), r = !1);
		} else {
			a = t.stateNode, ho(e, t), o = t.memoizedProps, u = Sc(n, o), a.props = u, d = t.pendingProps, f = a.context, l = n.contextType, c = Ai, typeof l == "object" && l && (c = wa(l)), s = n.getDerivedStateFromProps, (l = typeof s == "function" || typeof a.getSnapshotBeforeUpdate == "function") || typeof a.UNSAFE_componentWillReceiveProps != "function" && typeof a.componentWillReceiveProps != "function" || (o !== d || f !== c) && xc(t, a, r, c), po = !1, f = t.memoizedState, a.state = f, So(t, r, a, i), xo();
			var p = t.memoizedState;
			o !== d || f !== p || po || e !== null && e.dependencies !== null && Sa(e.dependencies) ? (typeof s == "function" && (vc(t, n, s, r), p = t.memoizedState), (u = po || bc(t, n, u, r, f, p, c) || e !== null && e.dependencies !== null && Sa(e.dependencies)) ? (l || typeof a.UNSAFE_componentWillUpdate != "function" && typeof a.componentWillUpdate != "function" || (typeof a.componentWillUpdate == "function" && a.componentWillUpdate(r, p, c), typeof a.UNSAFE_componentWillUpdate == "function" && a.UNSAFE_componentWillUpdate(r, p, c)), typeof a.componentDidUpdate == "function" && (t.flags |= 4), typeof a.getSnapshotBeforeUpdate == "function" && (t.flags |= 1024)) : (typeof a.componentDidUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 4), typeof a.getSnapshotBeforeUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 1024), t.memoizedProps = r, t.memoizedState = p), a.props = r, a.state = p, a.context = c, r = u) : (typeof a.componentDidUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 4), typeof a.getSnapshotBeforeUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 1024), r = !1);
		}
		return a = r, Wc(e, t), r = !!(t.flags & 128), a || r ? (a = t.stateNode, n = r && typeof n.getDerivedStateFromError != "function" ? null : a.render(), t.flags |= 1, e !== null && r ? (t.child = uo(t, e.child, null, i), t.child = uo(t, null, n, i)) : Pc(e, t, n, i), t.memoizedState = a.state, e = t.child) : e = ll(e, t, i), e;
	}
	function Jc(e, t, n, r) {
		return da(), t.flags |= 256, Pc(e, t, n, r), t.child;
	}
	var Yc = {
		dehydrated: null,
		treeContext: null,
		retryLane: 0,
		hydrationErrors: null
	};
	function Xc(e) {
		return {
			baseLanes: e,
			cachePool: qa()
		};
	}
	function Zc(e, t, n) {
		return e = e === null ? 0 : e.childLanes & ~n, t && (e |= ld), e;
	}
	function Qc(e, t, n) {
		var r = t.pendingProps, i = !1, a = !!(t.flags & 128), o;
		if ((o = a) || (o = e !== null && e.memoizedState === null ? !1 : !!(Lo.current & 2)), o && (i = !0, t.flags &= -129), o = !!(t.flags & 32), t.flags &= -33, e === null) {
			if (V) {
				if (i ? Mo(t) : Fo(), (e = B) ? (e = am(e, aa), e = e !== null && e.data !== "&" ? e : null, e !== null && (t.memoizedState = {
					dehydrated: e,
					treeContext: Yi === null ? null : {
						id: Xi,
						overflow: Zi
					},
					retryLane: 536870912,
					hydrationErrors: null
				}, n = zi(e), n.return = t, t.child = n, ra = t, B = null)) : e = null, e === null) throw sa(t);
				return t.lanes = sm(e) ? 32 : 536870912, null;
			}
			return a = r.children, r = r.fallback, i ? (Fo(), i = t.mode, a = el({
				mode: "hidden",
				children: a
			}, i), r = Li(r, i, n, null), a.return = t, r.return = t, a.sibling = r, t.child = a, r = t.child, r.memoizedState = Xc(n), r.childLanes = Zc(e, o, n), t.memoizedState = Yc, zc(null, r)) : (Mo(t), $c(t, a));
		}
		var s = e.memoizedState;
		if (s !== null) {
			var c = s.dehydrated;
			if (c !== null) return nl(e, t, a, o, r, c, s, n);
		}
		return i ? (Fo(), i = r.fallback, a = t.mode, s = e.child, c = s.sibling, r = Pi(s, {
			mode: "hidden",
			children: r.children
		}), r.subtreeFlags = s.subtreeFlags & 0x47f00000, c === null ? (i = Li(i, a, n, null), i.flags |= 2) : i = Pi(c, i), i.return = t, r.return = t, r.sibling = i, t.child = r, zc(null, r), r = t.child, i = e.child.memoizedState, i === null ? i = Xc(n) : (a = i.cachePool, a === null ? a = qa() : (s = Aa._currentValue, a = a.parent === s ? a : {
			parent: s,
			pool: s
		}), i = {
			baseLanes: i.baseLanes | n,
			cachePool: a
		}), r.memoizedState = i, r.childLanes = Zc(e, o, n), t.memoizedState = Yc, zc(e.child, r)) : (Mo(t), n = e.child, e = n.sibling, n = Pi(n, {
			mode: "visible",
			children: r.children
		}), n.return = t, n.sibling = null, e !== null && (o = t.deletions, o === null ? (t.deletions = [e], t.flags |= 16) : o.push(e)), t.child = n, t.memoizedState = null, n);
	}
	function $c(e, t) {
		return t = el({
			mode: "visible",
			children: t
		}, e.mode), t.return = e, e.child = t;
	}
	function el(e, t) {
		return e = Mi(22, e, null, t), e.lanes = 0, e;
	}
	function tl(e, t, n) {
		return uo(t, e.child, null, n), e = $c(t, t.pendingProps.children), e.flags |= 2, t.memoizedState = null, e;
	}
	function nl(e, t, n, r, a, o, s, c) {
		if (n) return t.flags & 256 ? (Mo(t), t.flags &= -257, tl(e, t, c)) : t.memoizedState === null ? (Fo(), o = a.fallback, s = t.mode, a = el({
			mode: "visible",
			children: a.children
		}, s), o = Li(o, s, c, null), o.flags |= 2, a.return = t, o.return = t, a.sibling = o, t.child = a, uo(t, e.child, null, c), a = t.child, a.memoizedState = Xc(c), a.childLanes = Zc(e, r, c), t.memoizedState = Yc, zc(null, a)) : (Fo(), t.child = e.child, t.flags |= 128, null);
		if (Mo(t), sm(o)) {
			if (r = o.nextSibling && o.nextSibling.dataset, r) var l = r.dgst;
			return r = l, r !== "" && (a = Error(i(419)), a.stack = "", a.digest = r, pa({
				value: a,
				source: null,
				stack: null
			})), tl(e, t, c);
		}
		if (Nc || xa(e, t, c, !1), r = (c & e.childLanes) !== 0, Nc || r) {
			if (To.current !== null) return tl(e, t, c);
			if (r = q, r !== null && (a = vt(r, c), a !== 0 && a !== s.retryLane)) throw s.retryLane = a, Di(e, a), Pd(r, e, a), Mc;
			return om(o) || Kd(), tl(e, t, c);
		}
		return om(o) ? (t.flags |= 192, t.child = e.child, null) : (e = s.treeContext, B = lm(o.nextSibling), ra = t, V = !0, ia = null, aa = !1, e !== null && na(t, e), t = $c(t, a.children), t.flags |= 0x8001000, t);
	}
	function rl(e, t, n) {
		e.lanes |= t;
		var r = e.alternate;
		r !== null && (r.lanes |= t), ya(e.return, t, n);
	}
	function il(e) {
		for (var t = null; e !== null;) {
			var n = e.alternate;
			n !== null && Bo(n) === null && (t = e), e = e.sibling;
		}
		return t;
	}
	function al(e, t, n, r, i, a) {
		var o = e.memoizedState;
		o === null ? e.memoizedState = {
			isBackwards: t,
			rendering: null,
			renderingStartTime: 0,
			last: r,
			tail: n,
			tailMode: i,
			treeForkCount: a
		} : (o.isBackwards = t, o.rendering = null, o.renderingStartTime = 0, o.last = r, o.tail = n, o.tailMode = i, o.treeForkCount = a);
	}
	function ol(e) {
		var t = e.child;
		for (e.child = null; t !== null;) {
			var n = t.sibling;
			t.sibling = e.child, e.child = t, t = n;
		}
	}
	function sl(e, t, n) {
		var r = t.pendingProps, i = r.revealOrder, a = r.tail;
		r = r.children;
		var o = Lo.current;
		if (t.flags & 128) return Ro(t, o), null;
		var s = !!(o & 2);
		if (s ? (o = o & 1 | 2, t.flags |= 128) : o &= 1, Ro(t, o), i === "backwards" && e !== null ? (ol(e), Pc(e, t, r, n), ol(e)) : Pc(e, t, r, n), r = V ? Ki : 0, !s && e !== null && e.flags & 128) e: for (e = t.child; e !== null;) {
			if (e.tag === 13) e.memoizedState !== null && rl(e, n, t);
			else if (e.tag === 19) rl(e, n, t);
			else if (e.child !== null) {
				e.child.return = e, e = e.child;
				continue;
			}
			if (e === t) break;
			for (; e.sibling === null;) {
				if (e.return === null || e.return === t) break e;
				e = e.return;
			}
			e.sibling.return = e.return, e = e.sibling;
		}
		switch (i) {
			case "backwards":
				n = il(t.child), n === null ? (i = t.child, t.child = null) : (i = n.sibling, n.sibling = null, ol(t)), al(t, !0, i, null, a, r);
				break;
			case "unstable_legacy-backwards":
				for (n = null, i = t.child, t.child = null; i !== null;) {
					if (e = i.alternate, e !== null && Bo(e) === null) {
						t.child = i;
						break;
					}
					e = i.sibling, i.sibling = n, n = i, i = e;
				}
				al(t, !0, n, null, a, r);
				break;
			case "together":
				al(t, !1, null, null, void 0, r);
				break;
			case "independent":
				t.memoizedState = null;
				break;
			default: n = il(t.child), n === null ? (i = t.child, t.child = null) : (i = n.sibling, n.sibling = null), al(t, !1, i, n, a, r);
		}
		return t.child;
	}
	function cl(e, t, n) {
		var r = t.pendingProps;
		return _a(t, t.type, r.value), Pc(e, t, r.children, n), t.child;
	}
	function ll(e, t, n) {
		if (e !== null && (t.dependencies = e.dependencies), od |= t.lanes, (n & t.childLanes) === 0) {
			if (e !== null) {
				if (xa(e, t, n, !1), (n & t.childLanes) === 0) return null;
			} else return null;
		}
		if (e !== null && t.child !== e.child) throw Error(i(153));
		if (t.child !== null) {
			for (e = t.child, n = Pi(e, e.pendingProps), t.child = n, n.return = t; e.sibling !== null;) e = e.sibling, n = n.sibling = Pi(e, e.pendingProps), n.return = t;
			n.sibling = null;
		}
		return t.child;
	}
	function ul(e, t) {
		return (e.lanes & t) !== 0 || (e = e.dependencies, !!(e !== null && Sa(e)));
	}
	function dl(e, t, n) {
		switch (t.tag) {
			case 3:
				Ee(t, t.stateNode.containerInfo), _a(t, Aa, e.memoizedState.cache), da();
				break;
			case 27:
			case 5:
				Oe(t);
				break;
			case 4:
				Ee(t, t.stateNode.containerInfo);
				break;
			case 10:
				_a(t, t.type, t.memoizedProps.value);
				break;
			case 31:
				if (t.memoizedState !== null) return t.flags |= 128, No(t), null;
				break;
			case 13:
				var r = t.memoizedState;
				if (r !== null) {
					if (r.dehydrated !== null) return Mo(t), t.flags |= 128, null;
					r = xa(e, t, n, !1);
					var i = t.child.childLanes;
					return r || (n & i) !== 0 ? Qc(e, t, n) : (Mo(t), e = ll(e, t, n), e === null ? null : e.sibling);
				}
				Mo(t);
				break;
			case 19:
				if (t.flags & 128) return sl(e, t, n);
				if (i = !!(e.flags & 128), r = (n & t.childLanes) !== 0, r ||= (xa(e, t, n, !1), (n & t.childLanes) !== 0), i) {
					if (r) return sl(e, t, n);
					t.flags |= 128;
				}
				if (i = t.memoizedState, i !== null && (i.rendering = null, i.tail = null, i.lastEffect = null), Ro(t, Lo.current), r) break;
				return null;
			case 22: return t.lanes = 0, Rc(e, t, n, t.pendingProps);
			case 24: _a(t, Aa, e.memoizedState.cache);
		}
		return ll(e, t, n);
	}
	function fl(e, t, n) {
		if (e !== null) {
			if (e.memoizedProps !== t.pendingProps) Nc = !0;
			else {
				if (!ul(e, n) && !(t.flags & 128)) return Nc = !1, dl(e, t, n);
				Nc = !!(e.flags & 131072);
			}
		} else Nc = !1, V && t.flags & 1048576 && $i(t, Ki, t.index);
		switch (t.lanes = 0, t.tag) {
			case 16:
				e: {
					var r = t.pendingProps;
					if (e = eo(t.elementType), t.type = e, typeof e == "function") Ni(e) ? (r = Sc(e, r), t.tag = 1, t = qc(null, t, e, r, n)) : (t.tag = 0, t = Gc(null, t, e, r, n));
					else {
						if (e != null) {
							var a = e.$$typeof;
							if (a === ae) {
								t.tag = 11, t = Fc(null, t, e, r, n);
								break e;
							}
							if (a === M) {
								t.tag = 14, t = Ic(null, t, e, r, n);
								break e;
							}
							if (a === A) {
								t.tag = 10, t.type = e, t = cl(null, t, n);
								break e;
							}
						}
						throw t = he(e) || e, Error(i(306, t, ""));
					}
				}
				return t;
			case 0: return Gc(e, t, t.type, t.pendingProps, n);
			case 1: return r = t.type, a = Sc(r, t.pendingProps), qc(e, t, r, a, n);
			case 3:
				e: {
					if (Ee(t, t.stateNode.containerInfo), e === null) throw Error(i(387));
					r = t.pendingProps;
					var o = t.memoizedState;
					a = o.element, ho(e, t), So(t, r, null, n);
					var s = t.memoizedState;
					if (r = s.cache, _a(t, Aa, r), r !== o.cache && ba(t, [Aa], n, !0), xo(), r = s.element, o.isDehydrated) {
						if (o = {
							element: r,
							isDehydrated: !1,
							cache: s.cache
						}, t.updateQueue.baseState = o, t.memoizedState = o, t.flags & 256) {
							t = Jc(e, t, r, n);
							break e;
						}
						if (r !== a) {
							a = Hi(Error(i(424)), t), pa(a), t = Jc(e, t, r, n);
							break e;
						}
						for (e = t.stateNode.containerInfo, e = e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, B = lm(e.firstChild), ra = t, V = !0, ia = null, aa = !0, n = fo(t, null, r, n), t.child = n; n;) n.flags = n.flags & -3 | 0x8001000, n = n.sibling;
					} else {
						if (da(), r === a) {
							t = ll(e, t, n);
							break e;
						}
						Pc(e, t, r, n);
					}
					t = t.child;
				}
				return t;
			case 26: return Wc(e, t), e === null ? (n = Nm(t.type, null, t.pendingProps, null)) ? t.memoizedState = n : V || (t.stateNode = fp(t.type, t.pendingProps, we.current, t)) : t.memoizedState = Nm(t.type, e.memoizedProps, t.pendingProps, e.memoizedState), null;
			case 27: return Oe(t), e === null && V && (r = t.stateNode = hm(t.type, t.pendingProps, we.current), ra = t, aa = !0, a = B, Sp(t.type) ? (um = a, B = lm(r.firstChild)) : B = a), Pc(e, t, t.pendingProps.children, n), Wc(e, t), e === null && (t.flags |= 4194304), t.child;
			case 5: return e === null && V && ((a = r = B) && (r = rm(r, t.type, t.pendingProps, aa), r === null ? a = !1 : (t.stateNode = r, ra = t, B = lm(r.firstChild), aa = !1, a = !0)), a || sa(t)), Oe(t), a = t.type, o = t.pendingProps, s = e === null ? null : e.memoizedProps, r = o.children, pp(a, o) ? r = null : s !== null && pp(a, s) && (t.flags |= 32), t.memoizedState !== null && (a = Qo(e, t, ts, null, null, n), sh._currentValue = a), Wc(e, t), Pc(e, t, r, n), t.child;
			case 6: return e === null && V && ((e = n = B) && (n = im(n, t.pendingProps, aa), n === null ? e = !1 : (t.stateNode = n, ra = t, B = null, e = !0)), e || sa(t)), null;
			case 13: return Qc(e, t, n);
			case 4: return Ee(t, t.stateNode.containerInfo), r = t.pendingProps, e === null ? t.child = uo(t, null, r, n) : Pc(e, t, r, n), t.child;
			case 11: return Fc(e, t, t.type, t.pendingProps, n);
			case 7: return r = t.pendingProps, Wc(e, t), Pc(e, t, r, n), t.child;
			case 8:
			case 12: return Pc(e, t, t.pendingProps.children, n), t.child;
			case 10: return cl(e, t, n);
			case 9: return a = t.type._context, r = t.pendingProps.children, Ca(t), a = wa(a), r = r(a), t.flags |= 1, Pc(e, t, r, n), t.child;
			case 14: return Ic(e, t, t.type, t.pendingProps, n);
			case 15: return Lc(e, t, t.type, t.pendingProps, n);
			case 19: return sl(e, t, n);
			case 31: return Uc(e, t, n);
			case 22: return Rc(e, t, n, t.pendingProps);
			case 24: return Ca(t), r = wa(Aa), e === null ? (a = Ga(), a === null && (a = q, o = ja(), a.pooledCache = o, o.refCount++, o !== null && (a.pooledCacheLanes |= n), a = o), t.memoizedState = {
				parent: r,
				cache: a
			}, mo(t), _a(t, Aa, a)) : ((e.lanes & n) !== 0 && (ho(e, t), So(t, null, null, n), xo()), a = e.memoizedState, o = t.memoizedState, a.parent === r ? (r = o.cache, _a(t, Aa, r), r !== a.cache && ba(t, [Aa], n, !0)) : (a = {
				parent: r,
				cache: r
			}, t.memoizedState = a, t.lanes === 0 && (t.memoizedState = t.updateQueue.baseState = a), _a(t, Aa, r))), Pc(e, t, t.pendingProps.children, n), t.child;
			case 30: return t.stateNode === null && (t.stateNode = {
				autoName: null,
				paired: null,
				clones: null,
				ref: null
			}), r = t.pendingProps, r.name != null && r.name !== "auto" ? t.flags |= e === null ? 18882560 : 18874368 : V && ea(t), e !== null && e.memoizedProps.name !== r.name ? t.flags |= 4194816 : Wc(e, t), Pc(e, t, r.children, n), t.child;
			case 29: throw t.pendingProps;
		}
		throw Error(i(156, t.tag));
	}
	function pl(e) {
		e.flags |= 4;
	}
	function ml(e, t, n, r, i) {
		var a;
		if ((a = !!(e.mode & 32)) && (a = n === null ? Jm(t, r) : Jm(t, r) && (r.src !== n.src || r.srcSet !== n.srcSet)), a) {
			if (e.flags |= 16777216, (i & 335544128) === i) {
				if (e.stateNode.complete) e.flags |= 8192;
				else if (Ud()) e.flags |= 8192;
				else throw to = Za, Ya;
			}
		} else e.flags &= -16777217;
	}
	function hl(e, t) {
		if (t.type !== "stylesheet" || t.state.loading & 4) e.flags &= -16777217;
		else if (e.flags |= 16777216, !Ym(t)) {
			if (Ud()) e.flags |= 8192;
			else throw to = Za, Ya;
		}
	}
	function gl(e, t) {
		t !== null && (e.flags |= 4), e.flags & 16384 && (t = e.tag === 22 ? 536870912 : ft(), e.lanes |= t, ud |= t);
	}
	function _l(e, t) {
		if (!V) switch (e.tailMode) {
			case "visible": break;
			case "collapsed":
				for (var n = e.tail, r = null; n !== null;) n.alternate !== null && (r = n), n = n.sibling;
				r === null ? t || e.tail === null ? e.tail = null : e.tail.sibling = null : r.sibling = null;
				break;
			default:
				for (t = e.tail, n = null; t !== null;) t.alternate !== null && (n = t), t = t.sibling;
				n === null ? e.tail = null : n.sibling = null;
		}
	}
	function W(e) {
		var t = e.alternate !== null && e.alternate.child === e.child, n = 0, r = 0;
		if (t) for (var i = e.child; i !== null;) n |= i.lanes | i.childLanes, r |= i.subtreeFlags & 0x47f00000, r |= i.flags & 0x47f00000, i.return = e, i = i.sibling;
		else for (i = e.child; i !== null;) n |= i.lanes | i.childLanes, r |= i.subtreeFlags, r |= i.flags, i.return = e, i = i.sibling;
		return e.subtreeFlags |= r, e.childLanes = n, t;
	}
	function vl(e, t, n) {
		var r = t.pendingProps;
		switch (ta(t), t.tag) {
			case 16:
			case 15:
			case 0:
			case 11:
			case 7:
			case 8:
			case 12:
			case 9:
			case 14:
			case 1: return W(t), null;
			case 3: return n = t.stateNode, r = null, e !== null && (r = e.memoizedState.cache), t.memoizedState.cache !== r && (t.flags |= 2048), va(Aa), De(), n.pendingContext && (n.context = n.pendingContext, n.pendingContext = null), (e === null || e.child === null) && (ua(t) ? pl(t) : e === null || e.memoizedState.isDehydrated && !(t.flags & 256) || (t.flags |= 1024, fa())), W(t), null;
			case 26:
				var a = t.type, o = t.memoizedState;
				return e === null ? (pl(t), o === null ? (W(t), ml(t, a, null, r, n)) : (W(t), hl(t, o))) : o ? o === e.memoizedState ? (W(t), t.flags &= -16777217) : (pl(t), W(t), hl(t, o)) : (e = e.memoizedProps, e !== r && pl(t), W(t), ml(t, a, e, r, n)), null;
			case 27:
				if (ke(t), n = we.current, a = t.type, e !== null && t.stateNode != null) e.memoizedProps !== r && pl(t);
				else {
					if (!r) {
						if (t.stateNode === null) throw Error(i(166));
						return W(t), t.subtreeFlags &= -33554433, null;
					}
					e = Se.current, ua(t) ? ca(t, e) : (e = hm(a, r, n), t.stateNode = e, pl(t));
				}
				return W(t), t.subtreeFlags &= -33554433, null;
			case 5:
				if (ke(t), a = t.type, e !== null && t.stateNode != null) e.memoizedProps !== r && pl(t);
				else {
					if (!r) {
						if (t.stateNode === null) throw Error(i(166));
						return W(t), t.subtreeFlags &= -33554433, null;
					}
					if (o = Se.current, ua(t)) ca(t, o);
					else {
						var s = lp(we.current);
						switch (o) {
							case 1:
								o = s.createElementNS("http://www.w3.org/2000/svg", a);
								break;
							case 2:
								o = s.createElementNS("http://www.w3.org/1998/Math/MathML", a);
								break;
							default: switch (a) {
								case "svg":
									o = s.createElementNS("http://www.w3.org/2000/svg", a);
									break;
								case "math":
									o = s.createElementNS("http://www.w3.org/1998/Math/MathML", a);
									break;
								case "script":
									o = s.createElement("div"), o.innerHTML = "<script><\/script>", o = o.removeChild(o.firstChild);
									break;
								case "select":
									o = typeof r.is == "string" ? s.createElement("select", { is: r.is }) : s.createElement("select"), r.multiple ? o.multiple = !0 : r.size && (o.size = r.size);
									break;
								default: o = typeof r.is == "string" ? s.createElement(a, { is: r.is }) : s.createElement(a);
							}
						}
						o[wt] = t, o[Tt] = r;
						e: for (s = t.child; s !== null;) {
							if (s.tag === 5 || s.tag === 6) o.appendChild(s.stateNode);
							else if (s.tag !== 4 && s.tag !== 27 && s.child !== null) {
								s.child.return = s, s = s.child;
								continue;
							}
							if (s === t) break;
							for (; s.sibling === null;) {
								if (s.return === null || s.return === t) break e;
								s = s.return;
							}
							s.sibling.return = s.return, s = s.sibling;
						}
						switch (t.stateNode = o, np(o, a, r), a) {
							case "button":
							case "input":
							case "select":
							case "textarea":
								r = !!r.autoFocus;
								break;
							case "img":
								r = !0;
								break;
							default: r = !1;
						}
						r && pl(t);
					}
				}
				return W(t), t.subtreeFlags &= -33554433, ml(t, t.type, e === null ? null : e.memoizedProps, t.pendingProps, n), null;
			case 6:
				if (e && t.stateNode != null) e.memoizedProps !== r && pl(t);
				else {
					if (typeof r != "string" && t.stateNode === null) throw Error(i(166));
					if (e = we.current, ua(t)) {
						if (e = t.stateNode, n = t.memoizedProps, r = null, a = ra, a !== null) switch (a.tag) {
							case 27:
							case 5: r = a.memoizedProps;
						}
						e[wt] = t, e = !!(e.nodeValue === n || r !== null && !0 === r.suppressHydrationWarning || ep(e.nodeValue, n)), e || sa(t, !0);
					} else e = lp(e).createTextNode(r), e[wt] = t, t.stateNode = e;
				}
				return W(t), null;
			case 31:
				if (n = t.memoizedState, e === null || e.memoizedState !== null) {
					if (r = ua(t), n !== null) {
						if (e === null) {
							if (!r) throw Error(i(318));
							if (e = t.memoizedState, e = e === null ? null : e.dehydrated, !e) throw Error(i(557));
							e[wt] = t;
						} else da(), !(t.flags & 128) && (t.memoizedState = null), t.flags |= 4;
						W(t), e = !1;
					} else n = fa(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = n), e = !0;
					if (!e) return t.flags & 256 ? (Io(t), t) : (Io(t), null);
					if (t.flags & 128) throw Error(i(558));
				}
				return W(t), null;
			case 13:
				if (r = t.memoizedState, e === null || e.memoizedState !== null && e.memoizedState.dehydrated !== null) {
					if (a = ua(t), r !== null && r.dehydrated !== null) {
						if (e === null) {
							if (!a) throw Error(i(318));
							if (a = t.memoizedState, a = a === null ? null : a.dehydrated, !a) throw Error(i(317));
							a[wt] = t;
						} else da(), !(t.flags & 128) && (t.memoizedState = null), t.flags |= 4;
						W(t), a = !1;
					} else a = fa(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = a), a = !0;
					if (!a) return t.flags & 256 ? (Io(t), t) : (Io(t), null);
				}
				return Io(t), t.flags & 128 ? (t.lanes = n, t) : (n = r !== null, e = e !== null && e.memoizedState !== null, n && (r = t.child, a = null, r.alternate !== null && r.alternate.memoizedState !== null && r.alternate.memoizedState.cachePool !== null && (a = r.alternate.memoizedState.cachePool.pool), o = null, r.memoizedState !== null && r.memoizedState.cachePool !== null && (o = r.memoizedState.cachePool.pool), o !== a && (r.flags |= 2048)), n !== e && n && (t.child.flags |= 8192), gl(t, t.updateQueue), W(t), null);
			case 4: return De(), e === null && Wf(t.stateNode.containerInfo), t.flags |= 67108864, W(t), null;
			case 10: return va(t.type), W(t), null;
			case 19:
				if (zo(t), r = t.memoizedState, r === null) return W(t), null;
				if (a = !!(t.flags & 128), o = r.rendering, o === null) {
					if (a) _l(r, !1);
					else {
						if (ad !== 0 || e !== null && e.flags & 128) for (e = t.child; e !== null;) {
							if (o = Bo(e), o !== null) {
								for (t.flags |= 128, _l(r, !1), e = o.updateQueue, t.updateQueue = e, gl(t, e), t.subtreeFlags = 0, e = n, n = t.child; n !== null;) Fi(n, e), n = n.sibling;
								return Ro(t, Lo.current & 1 | 2), V && Qi(t, r.treeForkCount), t.child;
							}
							e = e.sibling;
						}
						r.tail !== null && He() > gd && (t.flags |= 128, a = !0, _l(r, !1), t.lanes = 4194304);
					}
				} else {
					if (!a) {
						if (e = Bo(o), e !== null) {
							if (t.flags |= 128, a = !0, e = e.updateQueue, t.updateQueue = e, gl(t, e), _l(r, !0), r.tail === null && r.tailMode !== "collapsed" && r.tailMode !== "visible" && !o.alternate && !V) return W(t), null;
						} else 2 * He() - r.renderingStartTime > gd && n !== 536870912 && (t.flags |= 128, a = !0, _l(r, !1), t.lanes = 4194304);
					}
					r.isBackwards ? (o.sibling = t.child, t.child = o) : (e = r.last, e === null ? t.child = o : e.sibling = o, r.last = o);
				}
				if (r.tail !== null) {
					e = r.tail;
					e: {
						for (n = e; n !== null;) {
							if (n.alternate !== null) {
								n = !1;
								break e;
							}
							n = n.sibling;
						}
						n = !0;
					}
					return r.rendering = e, r.tail = e.sibling, r.renderingStartTime = He(), e.sibling = null, o = Lo.current, o = a ? o & 1 | 2 : o & 1, r.tailMode === "visible" || r.tailMode === "collapsed" || !n || V ? Ro(t, o) : (n = o, I(Ao, t), I(Lo, n), jo === null && (jo = t)), V && Qi(t, r.treeForkCount), e;
				}
				return W(t), null;
			case 22:
			case 23: return Io(t), ko(), r = t.memoizedState !== null, e === null ? r && (t.flags |= 8192) : e.memoizedState !== null !== r && (t.flags |= 8192), r ? n & 536870912 && !(t.flags & 128) && (W(t), t.subtreeFlags & 6 && (t.flags |= 8192)) : W(t), n = t.updateQueue, n !== null && gl(t, n.retryQueue), n = null, e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (n = e.memoizedState.cachePool.pool), r = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (r = t.memoizedState.cachePool.pool), r !== n && (t.flags |= 2048), e !== null && xe(Wa), null;
			case 24: return n = null, e !== null && (n = e.memoizedState.cache), t.memoizedState.cache !== n && (t.flags |= 2048), va(Aa), W(t), null;
			case 25: return null;
			case 30: return t.flags |= 33554432, W(t), null;
		}
		throw Error(i(156, t.tag));
	}
	function yl(e, t) {
		switch (ta(t), t.tag) {
			case 1: return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 3: return va(Aa), De(), e = t.flags, e & 65536 && !(e & 128) ? (t.flags = e & -65537 | 128, t) : null;
			case 26:
			case 27:
			case 5: return ke(t), null;
			case 31:
				if (t.memoizedState !== null) {
					if (Io(t), t.alternate === null) throw Error(i(340));
					da();
				}
				return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 13:
				if (Io(t), e = t.memoizedState, e !== null && e.dehydrated !== null) {
					if (t.alternate === null) throw Error(i(340));
					da();
				}
				return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 19: return zo(t), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, e = t.memoizedState, e !== null && (e.rendering = null, e.tail = null), t.flags |= 4, t) : null;
			case 4: return De(), null;
			case 10: return va(t.type), null;
			case 22:
			case 23: return Io(t), ko(), e !== null && xe(Wa), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 24: return va(Aa), null;
			default: return null;
		}
	}
	function bl(e, t) {
		switch (ta(t), t.tag) {
			case 3:
				va(Aa), De();
				break;
			case 26:
			case 27:
			case 5:
				ke(t);
				break;
			case 4:
				De();
				break;
			case 31:
				t.memoizedState !== null && Io(t);
				break;
			case 13:
				Io(t);
				break;
			case 19:
				zo(t);
				break;
			case 10:
				va(t.type);
				break;
			case 22:
			case 23:
				Io(t), ko(), e !== null && xe(Wa);
				break;
			case 24: va(Aa);
		}
	}
	function xl(e, t) {
		try {
			var n = t.updateQueue, r = n === null ? null : n.lastEffect;
			if (r !== null) {
				var i = r.next;
				n = i;
				do {
					if ((n.tag & e) === e) {
						r = void 0;
						var a = n.create, o = n.inst;
						r = a(), o.destroy = r;
					}
					n = n.next;
				} while (n !== i);
			}
		} catch (e) {
			Z(t, t.return, e);
		}
	}
	function Sl(e, t, n) {
		try {
			var r = t.updateQueue, i = r === null ? null : r.lastEffect;
			if (i !== null) {
				var a = i.next;
				r = a;
				do {
					if ((r.tag & e) === e) {
						var o = r.inst, s = o.destroy;
						if (s !== void 0) {
							o.destroy = void 0, i = t;
							var c = n, l = s;
							try {
								l();
							} catch (e) {
								Z(i, c, e);
							}
						}
					}
					r = r.next;
				} while (r !== a);
			}
		} catch (e) {
			Z(t, t.return, e);
		}
	}
	function Cl(e) {
		var t = e.updateQueue;
		if (t !== null) {
			var n = e.stateNode;
			try {
				wo(t, n);
			} catch (t) {
				Z(e, e.return, t);
			}
		}
	}
	function wl(e, t, n) {
		n.props = Sc(e.type, e.memoizedProps), n.state = e.memoizedState;
		try {
			n.componentWillUnmount();
		} catch (n) {
			Z(e, t, n);
		}
	}
	function Tl(e, t) {
		try {
			var n = e.ref;
			if (n !== null) {
				switch (e.tag) {
					case 26:
					case 27:
					case 5:
						var r = e.stateNode;
						break;
					case 30:
						var i = e.stateNode, a = _i(e.memoizedProps, i);
						(i.ref === null || i.ref.name !== a) && (i.ref = Pp(a)), r = i.ref;
						break;
					case 7:
						if (e.stateNode === null) {
							var o = new Fp(e);
							h(e.child, !1, Qp, o, void 0, void 0), e.stateNode = o;
						}
						r = e.stateNode;
						break;
					default: r = e.stateNode;
				}
				typeof n == "function" ? e.refCleanup = n(r) : n.current = r;
			}
		} catch (n) {
			Z(e, t, n);
		}
	}
	function El(e, t) {
		var n = e.ref, r = e.refCleanup;
		if (n !== null) {
			if (typeof r == "function") try {
				r();
			} catch (n) {
				Z(e, t, n);
			} finally {
				e.refCleanup = null, e = e.alternate, e != null && (e.refCleanup = null);
			}
			else if (typeof n == "function") try {
				n(null);
			} catch (n) {
				Z(e, t, n);
			}
			else n.current = null;
		}
	}
	function Dl(e, t) {
		if ((e.tag === 5 || e.tag === 27 || e.tag === 6) && e.alternate === null && t !== null) for (var n = 0; n < t.length; n++) em(e.stateNode, t[n]);
	}
	function Ol(e) {
		for (var t = e.return; t !== null && (jl(t) && em(e.stateNode, t.stateNode), !Al(t));) t = t.return;
	}
	function kl(e) {
		for (var t = e.return; t !== null && (jl(t) && tm(e.stateNode, t.stateNode), !Al(t));) t = t.return;
	}
	function Al(e) {
		return e.tag === 5 || e.tag === 3 || e.tag === 27;
	}
	function jl(e) {
		return e && e.tag === 7 && e.stateNode !== null;
	}
	function Ml(e) {
		var t = e.type, n = e.memoizedProps, r = e.stateNode;
		try {
			switch (t) {
				case "button":
				case "input":
				case "select":
				case "textarea":
					n.autoFocus && r.focus();
					break;
				case "img": n.src ? r.src = n.src : n.srcSet && (r.srcset = n.srcSet);
			}
		} catch (t) {
			Z(e, e.return, t);
		}
	}
	function Nl(e, t, n) {
		try {
			var r = e.stateNode;
			ip(r, e.type, n, t), r[Tt] = t;
		} catch (t) {
			Z(e, e.return, t);
		}
	}
	function Pl(e) {
		return e.tag === 5 || e.tag === 3 || e.tag === 26 || e.tag === 27 && Sp(e.type) || e.tag === 4;
	}
	function Fl(e) {
		e: for (;;) {
			for (; e.sibling === null;) {
				if (e.return === null || Pl(e.return)) return null;
				e = e.return;
			}
			for (e.sibling.return = e.return, e = e.sibling; e.tag !== 5 && e.tag !== 6 && e.tag !== 18;) {
				if (e.tag === 27 && Sp(e.type) || e.flags & 2 || e.child === null || e.tag === 4) continue e;
				e.child.return = e, e = e.child;
			}
			if (!(e.flags & 2)) return e.stateNode;
		}
	}
	function Il(e, t, n, r) {
		var i = e.tag;
		if (i === 5 || i === 6) i = e.stateNode, t ? (n.nodeType === 9 ? n.body : n.nodeName === "HTML" ? n.ownerDocument.body : n).insertBefore(i, t) : (t = n.nodeType === 9 ? n.body : n.nodeName === "HTML" ? n.ownerDocument.body : n, t.appendChild(i), n = n._reactRootContainer, n != null || t.onclick !== null || (t.onclick = yn)), Dl(e, r), L = !0;
		else if (i !== 4 && (i === 27 && (Dl(e, r), r = null, Sp(e.type) && (n = e.stateNode, t = null)), e = e.child, e !== null)) for (Il(e, t, n, r), e = e.sibling; e !== null;) Il(e, t, n, r), e = e.sibling;
	}
	function Ll(e, t, n, r) {
		var i = e.tag;
		if (i === 5 || i === 6) i = e.stateNode, t ? n.insertBefore(i, t) : n.appendChild(i), Dl(e, r), L = !0;
		else if (i !== 4 && (i === 27 && (Dl(e, r), r = null, Sp(e.type) && (n = e.stateNode)), e = e.child, e !== null)) for (Ll(e, t, n, r), e = e.sibling; e !== null;) Ll(e, t, n, r), e = e.sibling;
	}
	function Rl(e) {
		var t = e.stateNode, n = e.memoizedProps;
		try {
			for (var r = e.type, i = t.attributes; i.length;) t.removeAttributeNode(i[0]);
			np(t, r, n), t[wt] = e, t[Tt] = n;
		} catch (t) {
			Z(e, e.return, t);
		}
	}
	var zl = !1, Bl = null;
	function Vl(e) {
		(e.tag === 30 || e.subtreeFlags & 33554432) && (zl = !0);
	}
	var Hl = null;
	function Ul() {
		var e = Hl;
		return Hl = null, e;
	}
	var Wl = 0;
	function Gl(e, t, n, r, i) {
		return Wl = 0, Kl(e.child, t, n, r, i);
	}
	function Kl(e, t, n, r, i) {
		for (var a = !1; e !== null;) {
			if (e.tag === 5) {
				var o = e.stateNode;
				if (r !== null) {
					var s = Op(o);
					r.push(s), s.view && (a = !0);
				} else a || Op(o).view && (a = !0);
				zl = !0, Tp(o, Wl === 0 ? t : t + "_" + Wl, n), Wl++;
			} else e.tag === 22 && e.memoizedState !== null || e.tag === 30 && i || Kl(e.child, t, n, r, i) && (a = !0);
			e = e.sibling;
		}
		return a;
	}
	function ql(e, t) {
		for (; e !== null;) e.tag === 5 ? Ep(e.stateNode, e.memoizedProps) : e.tag === 22 && e.memoizedState !== null || e.tag === 30 && t || ql(e.child, t), e = e.sibling;
	}
	function Jl(e) {
		if (e.subtreeFlags & 18874368) for (e = e.child; e !== null;) {
			if ((e.tag !== 22 || e.memoizedState === null) && (Jl(e), e.tag === 30 && e.flags & 18874368 && e.stateNode.paired)) {
				var t = e.memoizedProps;
				if (t.name == null || t.name === "auto") throw Error(i(544));
				var n = t.name;
				t = yi(t.default, t.share), t !== "none" && (Gl(e, n, t, null, !1) || ql(e.child, !1));
			}
			e = e.sibling;
		}
	}
	function Yl(e, t) {
		if (e.tag === 30) {
			var n = e.stateNode, r = e.memoizedProps, i = _i(r, n), a = yi(r.default, n.paired ? r.share : r.enter);
			a === "none" ? Jl(e) : Gl(e, i, a, null, !1) ? (Jl(e), n.paired || t || Nd(e, r.onEnter)) : ql(e.child, !1);
		} else if (e.subtreeFlags & 33554432) for (e = e.child; e !== null;) Yl(e, t), e = e.sibling;
		else Jl(e);
	}
	function Xl(e) {
		if (Bl !== null && Bl.size !== 0) {
			var t = Bl;
			if (e.subtreeFlags & 18874368) for (e = e.child; e !== null;) {
				if (e.tag !== 22 || e.memoizedState === null) {
					if (e.tag === 30 && e.flags & 18874368) {
						var n = e.memoizedProps, r = n.name;
						if (r != null && r !== "auto") {
							var i = t.get(r);
							if (i !== void 0) {
								var a = yi(n.default, n.share);
								if (a !== "none" && (Gl(e, r, a, null, !1) ? (a = e.stateNode, i.paired = a, a.paired = i, Nd(e, n.onShare)) : ql(e.child, !1)), t.delete(r), t.size === 0) break;
							}
						}
					}
					Xl(e);
				}
				e = e.sibling;
			}
		}
	}
	function Zl(e) {
		if (e.tag === 30) {
			var t = e.memoizedProps, n = _i(t, e.stateNode), r = Bl === null ? void 0 : Bl.get(n), i = yi(t.default, r === void 0 ? t.exit : t.share);
			i !== "none" && (Gl(e, n, i, null, !1) ? r === void 0 ? Nd(e, t.onExit) : (i = e.stateNode, r.paired = i, i.paired = r, Bl.delete(n), Nd(e, t.onShare)) : ql(e.child, !1)), Bl !== null && Xl(e);
		} else if (e.subtreeFlags & 33554432) for (e = e.child; e !== null;) Zl(e), e = e.sibling;
		else Bl !== null && Xl(e);
	}
	function Ql(e) {
		for (e = e.child; e !== null;) {
			if (e.tag === 30) {
				var t = e.memoizedProps, n = _i(t, e.stateNode);
				t = yi(t.default, t.update), e.flags &= -5, t !== "none" && Gl(e, n, t, e.memoizedState = [], !1);
			} else e.subtreeFlags & 33554432 && Ql(e);
			e = e.sibling;
		}
	}
	function $l(e) {
		if (e.subtreeFlags & 18874368) for (e = e.child; e !== null;) {
			if (e.tag !== 22 || e.memoizedState === null) {
				if (e.tag === 30 && e.flags & 18874368) {
					var t = e.stateNode;
					t.paired !== null && (t.paired = null, ql(e.child, !1));
				}
				$l(e);
			}
			e = e.sibling;
		}
	}
	function eu(e) {
		if (e.tag === 30) e.stateNode.paired = null, ql(e.child, !1), $l(e);
		else if (e.subtreeFlags & 33554432) for (e = e.child; e !== null;) eu(e), e = e.sibling;
		else $l(e);
	}
	function tu(e) {
		for (e = e.child; e !== null;) e.tag === 30 ? ql(e.child, !1) : e.subtreeFlags & 33554432 && tu(e), e = e.sibling;
	}
	function nu(e, t, n, r, i, a, o) {
		for (var s = !1; t !== null;) {
			if (t.tag === 5) {
				var c = t.stateNode;
				if (a !== null && Wl < a.length) {
					var l = a[Wl], u = Op(c);
					(l.view || u.view) && (s = !0);
					var d;
					if (d = !(e.flags & 4)) {
						if (u.clip) d = !0;
						else {
							d = l.rect;
							var f = u.rect;
							d = d.y !== f.y || d.x !== f.x || d.height !== f.height || d.width !== f.width;
						}
					}
					d && (e.flags |= 4), u.abs ? u = !l.abs : (l = l.rect, u = u.rect, u = l.height !== u.height || l.width !== u.width), u && (e.flags |= 32);
				} else e.flags |= 32;
				e.flags & 4 && Tp(c, Wl === 0 ? n : n + "_" + Wl, i), s && e.flags & 4 || (Hl === null && (Hl = []), Hl.push(c, Wl === 0 ? r : r + "_" + Wl, t.memoizedProps)), Wl++;
			} else (t.tag !== 22 || t.memoizedState === null) && (t.tag === 30 && o ? e.flags |= t.flags & 32 : nu(e, t.child, n, r, i, a, o) && (s = !0));
			t = t.sibling;
		}
		return s;
	}
	function ru(e, t) {
		for (e = e.child; e !== null;) {
			if (e.tag === 30) {
				var n = e.memoizedProps, r = e.stateNode, i = _i(n, r), a = yi(n.default, n.update);
				if (t) {
					r = r.clones;
					var o = r === null ? null : r.map(kp);
				} else o = e.memoizedState, e.memoizedState = null;
				r = e;
				var s = e.child;
				Wl = 0, i = nu(r, s, i, i, a, o, !1), e.flags & 4 && i && (t || Nd(e, n.onUpdate));
			} else e.subtreeFlags & 33554432 && ru(e, t);
			e = e.sibling;
		}
	}
	var iu = !1, G = !1, au = !1, ou = !1, su = typeof WeakSet == "function" ? WeakSet : Set, cu = null, lu = !1, uu = !1, du = !1, fu = !1;
	function pu(e, t, n) {
		if (e = e.containerInfo, sp = gh, e = qr(e), Jr(e)) {
			if ("selectionStart" in e) var r = {
				start: e.selectionStart,
				end: e.selectionEnd
			};
			else e: {
				r = (r = e.ownerDocument) && r.defaultView || window;
				var i = r.getSelection && r.getSelection();
				if (i && i.rangeCount !== 0) {
					r = i.anchorNode;
					var a = i.anchorOffset, o = i.focusNode;
					i = i.focusOffset;
					try {
						r.nodeType, o.nodeType;
					} catch {
						r = null;
						break e;
					}
					var s = 0, c = -1, l = -1, u = 0, d = 0, f = e, p = null;
					t: for (;;) {
						for (var m; f !== r || a !== 0 && f.nodeType !== 3 || (c = s + a), f !== o || i !== 0 && f.nodeType !== 3 || (l = s + i), f.nodeType === 3 && (s += f.nodeValue.length), (m = f.firstChild) !== null;) p = f, f = m;
						for (;;) {
							if (f === e) break t;
							if (p === r && ++u === a && (c = s), p === o && ++d === i && (l = s), (m = f.nextSibling) !== null) break;
							f = p, p = f.parentNode;
						}
						f = m;
					}
					r = c === -1 || l === -1 ? null : {
						start: c,
						end: l
					};
				} else r = null;
			}
			r ||= {
				start: 0,
				end: 0
			};
		} else r = null;
		for (cp = {
			focusedElem: e,
			selectionRange: r
		}, gh = !1, n = (n & 335544064) === n, cu = t, t = n ? 9270 : 1024; cu !== null;) {
			if (e = cu, n && (r = e.deletions, r !== null)) for (a = 0; a < r.length; a++) n && Zl(r[a]);
			if (e.alternate === null && e.flags & 2) n && Vl(e), mu(n);
			else {
				if (e.tag === 22) {
					if (r = e.alternate, e.memoizedState !== null) {
						r !== null && r.memoizedState === null && n && Zl(r), mu(n);
						continue;
					}
					if (r !== null && r.memoizedState !== null) {
						n && Vl(e), mu(n);
						continue;
					}
				}
				r = e.child, (e.subtreeFlags & t) !== 0 && r !== null ? (r.return = e, cu = r) : (n && Ql(e), mu(n));
			}
		}
		Bl = null;
	}
	function mu(e) {
		for (; cu !== null;) {
			var t = cu, n = e, r = t.alternate, a = t.flags;
			switch (t.tag) {
				case 0:
				case 11:
				case 15: break;
				case 1:
					if (a & 1024 && r !== null) {
						n = void 0, a = r.memoizedProps, r = r.memoizedState;
						var o = t.stateNode;
						try {
							var s = Sc(t.type, a);
							n = o.getSnapshotBeforeUpdate(s, r), o.__reactInternalSnapshotBeforeUpdate = n;
						} catch (e) {
							Z(t, t.return, e);
						}
					}
					break;
				case 3:
					if (a & 1024) {
						if (r = t.stateNode.containerInfo, n = r.nodeType, n === 9) nm(r);
						else if (n === 1) switch (r.nodeName) {
							case "HEAD":
							case "HTML":
							case "BODY":
								nm(r);
								break;
							default: r.textContent = "";
						}
					}
					break;
				case 5:
				case 26:
				case 27:
				case 6:
				case 4:
				case 17: break;
				case 30:
					n && r !== null && (n = _i(r.memoizedProps, r.stateNode), a = t.memoizedProps, a = yi(a.default, a.update), a !== "none" && Gl(r, n, a, r.memoizedState = [], !0));
					break;
				default: if (a & 1024) throw Error(i(163));
			}
			if (r = t.sibling, r !== null) {
				r.return = t.return, cu = r;
				break;
			}
			cu = t.return;
		}
	}
	function hu(e, t, n) {
		var r = n.flags;
		switch (n.tag) {
			case 0:
			case 11:
			case 15:
				Fu(e, n), r & 4 && xl(5, n);
				break;
			case 1:
				if (Fu(e, n), r & 4) {
					if (e = n.stateNode, t === null) try {
						e.componentDidMount();
					} catch (e) {
						Z(n, n.return, e);
					}
					else {
						var i = Sc(n.type, t.memoizedProps);
						t = t.memoizedState;
						try {
							e.componentDidUpdate(i, t, e.__reactInternalSnapshotBeforeUpdate);
						} catch (e) {
							Z(n, n.return, e);
						}
					}
				}
				r & 64 && Cl(n), r & 512 && Tl(n, n.return);
				break;
			case 3:
				if (Fu(e, n), r & 64 && (e = n.updateQueue, e !== null)) {
					if (t = null, n.child !== null) switch (n.child.tag) {
						case 27:
						case 5:
						case 1: t = n.child.stateNode;
					}
					try {
						wo(e, t);
					} catch (e) {
						Z(n, n.return, e);
					}
				}
				break;
			case 27: t === null && r & 4 && Rl(n);
			case 26:
			case 5:
				Fu(e, n), t === null && r & 4 && Ml(n), r & 512 && Tl(n, n.return);
				break;
			case 12:
				Fu(e, n);
				break;
			case 31:
				Fu(e, n), r & 4 && wu(e, n);
				break;
			case 13:
				Fu(e, n), r & 4 && Tu(e, n), r & 64 && (e = n.memoizedState, e !== null && (e = e.dehydrated, e !== null && (n = _f.bind(null, n), cm(e, n))));
				break;
			case 22:
				if (r = n.memoizedState !== null || iu, !r) {
					var a = t !== null && t.memoizedState !== null || G;
					t = iu, i = G, iu = r, (G = a) && !i ? (r = 2, n.subtreeFlags & 8772 && (r |= 1), Lu(e, n, r)) : Fu(e, n), iu = t, G = i;
				}
				break;
			case 30:
				Fu(e, n), r & 512 && Tl(n, n.return);
				break;
			case 7: r & 512 && Tl(n, n.return);
			default: Fu(e, n);
		}
	}
	function gu(e, t) {
		for (e = e.child; e !== null;) _u(e, t), e = e.sibling;
	}
	function _u(e, t) {
		switch (e.tag) {
			case 5:
			case 26:
				try {
					var n = e.stateNode;
					if (t) {
						var r = n.style;
						typeof r.setProperty == "function" ? r.setProperty("display", "none", "important") : r.display = "none";
					} else {
						var i = e.stateNode, a = e.memoizedProps.style, o = a != null && a.hasOwnProperty("display") ? a.display : null;
						i.style.display = o == null || typeof o == "boolean" ? "" : ("" + o).trim();
					}
				} catch (t) {
					Z(e, e.return, t);
				}
				vu(e, t);
				break;
			case 6:
				try {
					e.stateNode.nodeValue = t ? "" : e.memoizedProps, L = !0;
				} catch (t) {
					Z(e, e.return, t);
				}
				break;
			case 18:
				try {
					var s = e.stateNode;
					t ? wp(s, !0) : wp(e.stateNode, !1);
				} catch (t) {
					Z(e, e.return, t);
				}
				break;
			case 22:
			case 23:
				e.memoizedState === null && gu(e, t);
				break;
			default: gu(e, t);
		}
	}
	function vu(e, t) {
		if (e.subtreeFlags & 67108864) for (e = e.child; e !== null;) {
			e: {
				var n = e, r = t;
				switch (n.tag) {
					case 4:
						_u(n, r);
						break e;
					case 22:
						n.memoizedState === null && vu(n, r);
						break e;
					default: vu(n, r);
				}
			}
			e = e.sibling;
		}
	}
	function yu(e) {
		var t = e.alternate;
		t !== null && (e.alternate = null, yu(t)), e.child = null, e.deletions = null, e.sibling = null, e.tag === 5 && (t = e.stateNode, t !== null && Nt(t)), e.stateNode = null, e.return = null, e.dependencies = null, e.memoizedProps = null, e.memoizedState = null, e.pendingProps = null, e.stateNode = null, e.updateQueue = null;
	}
	var bu = null, xu = !1;
	function Su(e, t, n) {
		for (n = n.child; n !== null;) Cu(e, t, n), n = n.sibling;
	}
	function Cu(e, t, n) {
		if (Qe && typeof Qe.onCommitFiberUnmount == "function") try {
			Qe.onCommitFiberUnmount(Ze, n);
		} catch {}
		switch (n.tag) {
			case 26:
				G || El(n, t), Su(e, t, n), n.memoizedState ? n.memoizedState.count-- : n.stateNode && !G && (n = n.stateNode, n.parentNode.removeChild(n));
				break;
			case 27:
				G || El(n, t), kl(n);
				var r = bu, i = xu;
				Sp(n.type) && (bu = n.stateNode, xu = !1), Su(e, t, n), gm(n.stateNode, n.type, n.memoizedProps), bu = r, xu = i;
				break;
			case 5: G || El(n, t), kl(n);
			case 6:
				if (n.tag === 6 && kl(n), r = bu, i = xu, bu = null, Su(e, t, n), bu = r, xu = i, bu !== null) {
					if (xu) try {
						(bu.nodeType === 9 ? bu.body : bu.nodeName === "HTML" ? bu.ownerDocument.body : bu).removeChild(n.stateNode), L = !0;
					} catch (e) {
						Z(n, t, e);
					}
					else try {
						bu.removeChild(n.stateNode), L = !0;
					} catch (e) {
						Z(n, t, e);
					}
				}
				break;
			case 18:
				bu !== null && (xu ? (e = bu, Cp(e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, n.stateNode), Hh(e)) : Cp(bu, n.stateNode));
				break;
			case 4:
				r = bu, i = xu, bu = n.stateNode.containerInfo, xu = !0, Su(e, t, n), bu = r, xu = i;
				break;
			case 0:
			case 11:
			case 14:
			case 15:
				Sl(2, n, t), G || Sl(4, n, t), Su(e, t, n);
				break;
			case 1:
				G || (El(n, t), r = n.stateNode, typeof r.componentWillUnmount == "function" && wl(n, t, r)), Su(e, t, n);
				break;
			case 21:
				Su(e, t, n);
				break;
			case 22:
				G = (r = G) || n.memoizedState !== null, Su(e, t, n), G = r;
				break;
			case 30:
				El(n, t), Su(e, t, n);
				break;
			case 7:
				G || El(n, t), Su(e, t, n);
				break;
			default: Su(e, t, n);
		}
	}
	function wu(e, t) {
		if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null))) {
			e = e.dehydrated;
			try {
				Hh(e);
			} catch (e) {
				Z(t, t.return, e);
			}
		}
	}
	function Tu(e, t) {
		if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null && (e = e.dehydrated, e !== null)))) try {
			Hh(e);
		} catch (e) {
			Z(t, t.return, e);
		}
	}
	function Eu(e) {
		switch (e.tag) {
			case 31:
			case 13:
			case 19:
				var t = e.stateNode;
				return t === null && (t = e.stateNode = new su()), t;
			case 22: return e = e.stateNode, t = e._retryCache, t === null && (t = e._retryCache = new su()), t;
			default: throw Error(i(435, e.tag));
		}
	}
	function Du(e, t) {
		var n = Eu(e);
		t.forEach(function(t) {
			if (!n.has(t)) {
				n.add(t);
				var r = vf.bind(null, e, t);
				t.then(r, r);
			}
		});
	}
	function Ou(e, t, n) {
		var r = t.deletions;
		if (r !== null) for (var a = 0; a < r.length; a++) {
			var o = r[a], s = e, c = t, l = c;
			e: for (; l !== null;) {
				switch (l.tag) {
					case 27:
						if (Sp(l.type)) {
							bu = l.stateNode, xu = !1;
							break e;
						}
						break;
					case 5:
						bu = l.stateNode, xu = !1;
						break e;
					case 3:
					case 4:
						bu = l.stateNode.containerInfo, xu = !0;
						break e;
				}
				l = l.return;
			}
			if (bu === null) throw Error(i(160));
			Cu(s, c, o), bu = null, xu = !1, s = o.alternate, s !== null && (s.return = null), o.return = null;
		}
		if (t.subtreeFlags & 13886) for (t = t.child; t !== null;) Au(t, e, n), t = t.sibling;
	}
	var ku = null;
	function Au(e, t, n) {
		var r = e.alternate, a = e.flags;
		switch (e.tag) {
			case 0:
			case 11:
			case 14:
			case 15:
				if (a & 4 && (r = e.updateQueue, r = r === null ? null : r.events, r !== null)) for (var o = 0; o < r.length; o++) {
					var s = r[o];
					s.ref.impl = s.nextImpl;
				}
				Ou(t, e, n), ju(e), a & 4 && (Sl(3, e, e.return), xl(3, e), Sl(5, e, e.return));
				break;
			case 1:
				Ou(t, e, n), ju(e), a & 512 && (G || r === null || El(r, r.return)), a & 64 && iu && (e = e.updateQueue, e !== null && (t = e.callbacks, t !== null && (n = e.shared.hiddenCallbacks, e.shared.hiddenCallbacks = n === null ? t : n.concat(t))));
				break;
			case 26:
				if (o = ku, Ou(t, e, n), ju(e), a & 512 && (G || r === null || El(r, r.return)), a & 4) {
					if (a = r === null ? null : r.memoizedState, n = e.memoizedState, r === null) {
						if (n === null) {
							if (e.stateNode === null) {
								if (iu) e.stateNode = fp(e.type, e.memoizedProps, t.containerInfo, e);
								else {
									e: {
										t = e.type, n = e.memoizedProps, a = o.ownerDocument || o;
										t: switch (t) {
											case "title":
												r = a.getElementsByTagName("title")[0], (!r || r[jt] || r[wt] || r.namespaceURI === "http://www.w3.org/2000/svg" || r.hasAttribute("itemprop")) && (r = a.createElement(t), a.head.insertBefore(r, a.querySelector("head > title"))), np(r, t, n), r[wt] = e, Rt(r), t = r;
												break e;
											case "link":
												if (o = Gm("link", "href", a).get(t + (n.href || ""))) {
													for (s = 0; s < o.length; s++) if (r = o[s], r.getAttribute("href") === (n.href == null || n.href === "" ? null : n.href) && r.getAttribute("rel") === (n.rel == null ? null : n.rel) && r.getAttribute("title") === (n.title == null ? null : n.title) && r.getAttribute("crossorigin") === (n.crossOrigin == null ? null : n.crossOrigin)) {
														o.splice(s, 1);
														break t;
													}
												}
												r = a.createElement(t), np(r, t, n), a.head.appendChild(r);
												break;
											case "meta":
												if (o = Gm("meta", "content", a).get(t + (n.content || ""))) {
													for (s = 0; s < o.length; s++) if (r = o[s], r.getAttribute("content") === (n.content == null ? null : "" + n.content) && r.getAttribute("name") === (n.name == null ? null : n.name) && r.getAttribute("property") === (n.property == null ? null : n.property) && r.getAttribute("http-equiv") === (n.httpEquiv == null ? null : n.httpEquiv) && r.getAttribute("charset") === (n.charSet == null ? null : n.charSet)) {
														o.splice(s, 1);
														break t;
													}
												}
												r = a.createElement(t), np(r, t, n), a.head.appendChild(r);
												break;
											default: throw Error(i(468, t));
										}
										r[wt] = e, Rt(r), t = r;
									}
									e.stateNode = t;
								}
							} else iu || Km(o, e.type, e.stateNode);
						} else e.stateNode = Bm(o, n, e.memoizedProps);
					} else a === n ? n === null && e.stateNode !== null && Nl(e, e.memoizedProps, r.memoizedProps) : (a === null ? (t = r.stateNode, t === null || G || t.parentNode.removeChild(t)) : a.count--, n === null ? iu || Km(o, e.type, e.stateNode) : Bm(o, n, e.memoizedProps));
				}
				break;
			case 27:
				Ou(t, e, n), ju(e), a & 512 && (G || r === null || El(r, r.return)), r !== null && a & 4 && Nl(e, e.memoizedProps, r.memoizedProps);
				break;
			case 5:
				if (o = au, au = !1, Ou(t, e, n), au = o, ju(e), a & 512 && (G || r === null || El(r, r.return)), e.flags & 32) {
					t = e.stateNode;
					try {
						dn(t, ""), L = !0;
					} catch (t) {
						Z(e, e.return, t);
					}
				}
				a & 4 && e.stateNode != null && (t = e.memoizedProps, Nl(e, t, r === null ? t : r.memoizedProps)), a & 1024 && (ou = !0);
				break;
			case 6:
				if (Ou(t, e, n), ju(e), a & 4) {
					if (e.stateNode === null) throw Error(i(162));
					t = e.memoizedProps, n = e.stateNode;
					try {
						n.nodeValue = t, L = !0;
					} catch (t) {
						Z(e, e.return, t);
					}
				}
				break;
			case 3:
				if (L = !1, Wm = null, o = ku, ku = bm(t.containerInfo), Ou(t, e, n), ku = o, ju(e), a & 4 && r !== null && r.memoizedState.isDehydrated) try {
					Hh(t.containerInfo);
				} catch (t) {
					Z(e, e.return, t);
				}
				ou && (ou = !1, Mu(e)), L = !1;
				break;
			case 4:
				a = au, au = iu, r = Jt(), o = ku, ku = bm(e.stateNode.containerInfo), Ou(t, e, n), ju(e), ku = o, L && uu && (du = !0), L = r, au = a;
				break;
			case 12:
				Ou(t, e, n), ju(e);
				break;
			case 31:
				Ou(t, e, n), ju(e), a & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Du(e, t)));
				break;
			case 13:
				Ou(t, e, n), ju(e), e.child.flags & 8192 && e.memoizedState !== null != (r !== null && r.memoizedState !== null) && (md = He()), a & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Du(e, t)));
				break;
			case 22:
				o = e.memoizedState !== null, s = r !== null && r.memoizedState !== null;
				var c = iu, l = G, u = au;
				iu = c || o, au = u || o, G = l || s, Ou(t, e, n), G = l, au = u, iu = c, ju(e), a & 8192 && (t = e.stateNode, t._visibility = o ? t._visibility & -2 : t._visibility | 1, !o || r === null || s || iu || G || (t = s || G, n = iu, r = G, iu = o || iu, G = t, Iu(e, 2), iu = n, G = r), !o && au || gu(e, o)), a & 4 && (t = e.updateQueue, t !== null && (n = t.retryQueue, n !== null && (t.retryQueue = null, Du(e, n))));
				break;
			case 19:
				Ou(t, e, n), ju(e), a & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Du(e, t)));
				break;
			case 30:
				a & 512 && (G || r === null || El(r, r.return)), a = Jt(), o = uu, s = (n & 335544064) === n, c = e.memoizedProps, uu = s && yi(c.default, c.update) !== "none", Ou(t, e, n), ju(e), s && r !== null && L && (e.flags |= 4), uu = o, L = a;
				break;
			case 21: break;
			case 7: a & 512 && (G || r === null || El(r, r.return)), r && r.stateNode !== null && (r.stateNode._fragmentFiber = e);
			default: Ou(t, e, n), ju(e);
		}
	}
	function ju(e) {
		var t = e.flags;
		if (t & 2) {
			try {
				for (var n, r = e.return; r !== null;) {
					if (Pl(r)) {
						n = r;
						break;
					}
					r = r.return;
				}
				r = null;
				for (var a = e.return; a !== null;) {
					if (jl(a)) {
						var o = a.stateNode;
						r === null ? r = [o] : r.push(o);
					}
					if (Al(a)) break;
					a = a.return;
				}
				var s = r;
				if (n == null) throw Error(i(160));
				switch (n.tag) {
					case 27:
						var c = n.stateNode;
						Ll(e, Fl(e), c, s);
						break;
					case 5:
						var l = n.stateNode;
						n.flags & 32 && (dn(l, ""), n.flags &= -33), Ll(e, Fl(e), l, s);
						break;
					case 3:
					case 4:
						var u = n.stateNode.containerInfo;
						Il(e, Fl(e), u, s);
						break;
					default: throw Error(i(161));
				}
			} catch (t) {
				Z(e, e.return, t);
			}
			e.flags &= -3;
		}
		t & 4096 && (e.flags &= -4097);
	}
	function Mu(e) {
		if (e.subtreeFlags & 1024) for (e = e.child; e !== null;) {
			var t = e;
			Mu(t), t.tag === 5 && t.flags & 1024 && (t = t.stateNode, gh = !0, t.reset(), gh = !1), e = e.sibling;
		}
	}
	function Nu(e, t) {
		if (t.subtreeFlags & 9270) for (t = t.child; t !== null;) Pu(t, e), t = t.sibling;
		else ru(t, !1);
	}
	function Pu(e, t) {
		var n = e.alternate;
		if (n === null) Yl(e, !1);
		else switch (e.tag) {
			case 3:
				if (fu = lu = !1, Ul(), Nu(t, e), !lu && !du) {
					if (e = Hl, e !== null) for (var r = 0; r < e.length; r += 3) {
						n = e[r];
						var i = e[r + 1];
						Ep(n, e[r + 2]), n = n.ownerDocument.documentElement, n !== null && n.animate({
							opacity: [0, 0],
							pointerEvents: ["none", "none"]
						}, {
							duration: 0,
							fill: "forwards",
							pseudoElement: "::view-transition-group(" + i + ")"
						});
					}
					e = t.containerInfo, e = e.nodeType === 9 ? e.documentElement : e.ownerDocument.documentElement, e !== null && e.style.viewTransitionName === "" && (e.style.viewTransitionName = "none", e.animate({
						opacity: [0, 0],
						pointerEvents: ["none", "none"]
					}, {
						duration: 0,
						fill: "forwards",
						pseudoElement: "::view-transition-group(root)"
					}), e.animate({
						width: [0, 0],
						height: [0, 0]
					}, {
						duration: 0,
						fill: "forwards",
						pseudoElement: "::view-transition"
					})), fu = !0;
				}
				Hl = null;
				break;
			case 5:
				Nu(t, e);
				break;
			case 4:
				r = lu, lu = !1, Nu(t, e), lu && (du = !0), lu = r;
				break;
			case 22:
				e.memoizedState === null && (n.memoizedState === null ? Nu(t, e) : Yl(e, !1));
				break;
			case 30:
				r = lu, i = Ul(), lu = !1, Nu(t, e), lu && (e.flags |= 4);
				var a = e.memoizedProps, o = e.stateNode;
				t = _i(a, o), o = _i(n.memoizedProps, o);
				var s = yi(a.default, a.update);
				s === "none" ? t = !1 : (a = n.memoizedState, n.memoizedState = null, n = e.child, Wl = 0, t = nu(e, n, t, o, s, a, !0), Wl !== (a === null ? 0 : a.length) && (e.flags |= 32)), e.flags & 4 && t ? (Nd(e, e.memoizedProps.onUpdate), Hl = i) : i !== null && (i.push.apply(i, Hl), Hl = i), lu = e.flags & 32 ? !0 : r;
				break;
			default: Nu(t, e);
		}
	}
	function Fu(e, t) {
		if (t.subtreeFlags & 8772) for (t = t.child; t !== null;) hu(e, t.alternate, t), t = t.sibling;
	}
	function Iu(e, t) {
		for (e = e.child; e !== null;) {
			var n = e, r = t;
			switch (n.tag) {
				case 0:
				case 11:
				case 14:
				case 15:
					Sl(4, n, n.return), Iu(n, r);
					break;
				case 1:
					El(n, n.return);
					var i = n.stateNode;
					typeof i.componentWillUnmount == "function" && wl(n, n.return, i), Iu(n, r);
					break;
				case 27: r & 2 && gm(n.stateNode, n.type, n.memoizedProps);
				case 5:
					El(n, n.return), n.tag !== 5 && n.tag !== 27 || kl(n), Iu(n, r);
					break;
				case 6:
					kl(n);
					break;
				case 26:
					El(n, n.return), i = n.stateNode, n.memoizedState !== null || i === null || G || i.parentNode.removeChild(i), Iu(n, r);
					break;
				case 22:
					n.memoizedState === null && Iu(n, r);
					break;
				case 30:
					El(n, n.return), Iu(n, r);
					break;
				case 7: El(n, n.return);
				default: Iu(n, r);
			}
			e = e.sibling;
		}
	}
	function Lu(e, t, n) {
		for (n = t.subtreeFlags & 8772 ? n : n & -2, t = t.child; t !== null;) {
			var r = t.alternate, i = e, a = t, o = a.flags, s = !!(n & 1);
			switch (a.tag) {
				case 0:
				case 11:
				case 15:
					Lu(i, a, n), xl(4, a);
					break;
				case 1:
					if (Lu(i, a, n), r = a, i = r.stateNode, typeof i.componentDidMount == "function") try {
						i.componentDidMount();
					} catch (e) {
						Z(r, r.return, e);
					}
					if (r = a, i = r.updateQueue, i !== null) {
						var c = r.stateNode;
						try {
							var l = i.shared.hiddenCallbacks;
							if (l !== null) for (i.shared.hiddenCallbacks = null, i = 0; i < l.length; i++) Co(l[i], c);
						} catch (e) {
							Z(r, r.return, e);
						}
					}
					s && o & 64 && Cl(a), Tl(a, a.return);
					break;
				case 27: n & 2 && Rl(a);
				case 5:
					a.tag !== 5 && a.tag !== 27 || Ol(a), Lu(i, a, n), s && r === null && o & 4 && Ml(a), Tl(a, a.return);
					break;
				case 6:
					Ol(a);
					break;
				case 26:
					c = a.stateNode, a.memoizedState !== null || c === null || iu || Km(bm(c.ownerDocument), a.type, c), Lu(i, a, n), s && r === null && o & 4 && Ml(a), Tl(a, a.return);
					break;
				case 12:
					Lu(i, a, n);
					break;
				case 31:
					Lu(i, a, n), s && o & 4 && wu(i, a);
					break;
				case 13:
					Lu(i, a, n), s && o & 4 && Tu(i, a);
					break;
				case 22:
					a.memoizedState === null && Lu(i, a, n), Tl(a, a.return);
					break;
				case 30:
					Lu(i, a, n), Tl(a, a.return);
					break;
				case 7: Tl(a, a.return);
				default: Lu(i, a, n);
			}
			t = t.sibling;
		}
	}
	function Ru(e, t) {
		var n = null;
		e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (n = e.memoizedState.cachePool.pool), e = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (e = t.memoizedState.cachePool.pool), e !== n && (e != null && e.refCount++, n != null && Ma(n));
	}
	function zu(e, t) {
		e = null, t.alternate !== null && (e = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== e && (t.refCount++, e != null && Ma(e));
	}
	function Bu(e, t, n, r) {
		var i = (n & 335544064) === n;
		if (t.subtreeFlags & (i ? 10262 : 10256)) for (t = t.child; t !== null;) Vu(e, t, n, r), t = t.sibling;
		else i && tu(t);
	}
	function Vu(e, t, n, r) {
		var i = (n & 335544064) === n;
		i && t.alternate === null && t.return !== null && t.return.alternate !== null && eu(t);
		var a = t.flags;
		switch (t.tag) {
			case 0:
			case 11:
			case 15:
				Bu(e, t, n, r), a & 2048 && xl(9, t);
				break;
			case 1:
				Bu(e, t, n, r);
				break;
			case 3:
				Bu(e, t, n, r), i && fu && (e = e.containerInfo, e = e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, e.style.viewTransitionName === "root" && (e.style.viewTransitionName = ""), e = e.ownerDocument.documentElement, e !== null && e.style.viewTransitionName === "none" && (e.style.viewTransitionName = "")), a & 2048 && (a = null, t.alternate !== null && (a = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== a && (t.refCount++, a != null && Ma(a)));
				break;
			case 12:
				if (a & 2048) {
					Bu(e, t, n, r), a = t.stateNode;
					try {
						var o = t.memoizedProps, s = o.id, c = o.onPostCommit;
						typeof c == "function" && c(s, t.alternate === null ? "mount" : "update", a.passiveEffectDuration, -0);
					} catch (e) {
						Z(t, t.return, e);
					}
				} else Bu(e, t, n, r);
				break;
			case 31:
			case 13:
				Bu(e, t, n, r);
				break;
			case 23: break;
			case 22:
				o = t.stateNode, s = t.alternate, t.memoizedState === null ? (i && s !== null && s.memoizedState !== null && eu(t), o._visibility & 2 ? Bu(e, t, n, r) : (o._visibility |= 2, Hu(e, t, n, r, !!(t.subtreeFlags & 10256) || !1))) : (i && s !== null && s.memoizedState === null && eu(s), o._visibility & 2 ? Bu(e, t, n, r) : Uu(e, t)), a & 2048 && Ru(s, t);
				break;
			case 24:
				Bu(e, t, n, r), a & 2048 && zu(t.alternate, t);
				break;
			case 30:
				i && (a = t.alternate, a !== null && (ql(a.child, !0), ql(t.child, !0))), Bu(e, t, n, r);
				break;
			default: Bu(e, t, n, r);
		}
	}
	function Hu(e, t, n, r, i) {
		for (i &&= !!(t.subtreeFlags & 10256) || !1, t = t.child; t !== null;) {
			var a = e, o = t, s = n, c = r, l = o.flags;
			switch (o.tag) {
				case 0:
				case 11:
				case 15:
					Hu(a, o, s, c, i), xl(8, o);
					break;
				case 23: break;
				case 22:
					var u = o.stateNode;
					o.memoizedState === null ? (u._visibility |= 2, Hu(a, o, s, c, i)) : u._visibility & 2 ? Hu(a, o, s, c, i) : Uu(a, o), i && l & 2048 && Ru(o.alternate, o);
					break;
				case 24:
					Hu(a, o, s, c, i), i && l & 2048 && zu(o.alternate, o);
					break;
				default: Hu(a, o, s, c, i);
			}
			t = t.sibling;
		}
	}
	function Uu(e, t) {
		if (t.subtreeFlags & 10256) for (t = t.child; t !== null;) {
			var n = e, r = t, i = r.flags;
			switch (r.tag) {
				case 22:
					Uu(n, r), i & 2048 && Ru(r.alternate, r);
					break;
				case 24:
					Uu(n, r), i & 2048 && zu(r.alternate, r);
					break;
				default: Uu(n, r);
			}
			t = t.sibling;
		}
	}
	var Wu = 8192;
	function Gu(e, t, n) {
		if (e.subtreeFlags & Wu) for (e = e.child; e !== null;) Ku(e, t, n), e = e.sibling;
	}
	function Ku(e, t, n) {
		switch (e.tag) {
			case 26:
				Gu(e, t, n), e.flags & Wu && (e.memoizedState === null ? (e = e.stateNode, (t & 335544128) === t && Zm(n, e)) : Qm(n, ku, e.memoizedState, e.memoizedProps));
				break;
			case 5:
				Gu(e, t, n), e.flags & Wu && (e = e.stateNode, (t & 335544128) === t && Zm(n, e));
				break;
			case 3:
			case 4:
				var r = ku;
				ku = bm(e.stateNode.containerInfo), Gu(e, t, n), ku = r;
				break;
			case 22:
				e.memoizedState === null && (r = e.alternate, r !== null && r.memoizedState !== null ? (r = Wu, Wu = 16777216, Gu(e, t, n), Wu = r) : Gu(e, t, n));
				break;
			case 30:
				if ((e.flags & Wu) !== 0 && (r = e.memoizedProps.name, r != null && r !== "auto")) {
					var i = e.stateNode;
					i.paired = null, Bl === null && (Bl = /* @__PURE__ */ new Map()), Bl.set(r, i);
				}
				Gu(e, t, n);
				break;
			default: Gu(e, t, n);
		}
	}
	function qu(e) {
		var t = e.alternate;
		if (t !== null && (e = t.child, e !== null)) {
			t.child = null;
			do
				t = e.sibling, e.sibling = null, e = t;
			while (e !== null);
		}
	}
	function Ju(e) {
		var t = e.deletions;
		if (e.flags & 16) {
			if (t !== null) for (var n = 0; n < t.length; n++) {
				var r = t[n];
				cu = r, Zu(r, e);
			}
			qu(e);
		}
		if (e.subtreeFlags & 10256) for (e = e.child; e !== null;) Yu(e), e = e.sibling;
	}
	function Yu(e) {
		switch (e.tag) {
			case 0:
			case 11:
			case 15:
				Ju(e), e.flags & 2048 && Sl(9, e, e.return);
				break;
			case 3:
			case 12:
				Ju(e);
				break;
			case 22:
				var t = e.stateNode;
				e.memoizedState !== null && t._visibility & 2 && (e.return === null || e.return.tag !== 13) ? (t._visibility &= -3, Xu(e)) : Ju(e);
				break;
			default: Ju(e);
		}
	}
	function Xu(e) {
		var t = e.deletions;
		if (e.flags & 16) {
			if (t !== null) for (var n = 0; n < t.length; n++) {
				var r = t[n];
				cu = r, Zu(r, e);
			}
			qu(e);
		}
		for (e = e.child; e !== null;) {
			switch (t = e, t.tag) {
				case 0:
				case 11:
				case 15:
					Sl(8, t, t.return), Xu(t);
					break;
				case 22:
					n = t.stateNode, n._visibility & 2 && (n._visibility &= -3, Xu(t));
					break;
				default: Xu(t);
			}
			e = e.sibling;
		}
	}
	function Zu(e, t) {
		for (; cu !== null;) {
			var n = cu;
			switch (n.tag) {
				case 0:
				case 11:
				case 15:
					Sl(8, n, t);
					break;
				case 23:
				case 22:
					if (n.memoizedState !== null && n.memoizedState.cachePool !== null) {
						var r = n.memoizedState.cachePool.pool;
						r != null && r.refCount++;
					}
					break;
				case 24: Ma(n.memoizedState.cache);
			}
			if (r = n.child, r !== null) r.return = n, cu = r;
			else for (n = e; cu !== null;) {
				r = cu;
				var i = r.sibling, a = r.return;
				if (yu(r), r === n) {
					cu = null;
					break;
				}
				if (i !== null) {
					i.return = a, cu = i;
					break;
				}
				cu = a;
			}
		}
	}
	var Qu = {
		getCacheForType: function(e) {
			var t = wa(Aa), n = t.data.get(e);
			return n === void 0 && (n = e(), t.data.set(e, n)), n;
		},
		cacheSignal: function() {
			return wa(Aa).controller.signal;
		}
	}, $u = typeof WeakMap == "function" ? WeakMap : Map, K = 0, q = null, J = null, Y = 0, X = 0, ed = null, td = !1, nd = !1, rd = !1, id = 0, ad = 0, od = 0, sd = 0, cd = 0, ld = 0, ud = 0, dd = null, fd = null, pd = !1, md = 0, hd = 0, gd = 1e400, _d = null, vd = null, yd = 0, bd = null, xd = null, Sd = 0, Cd = 0, wd = null, Td = null, Ed = null, Dd = null, Od = null, kd = 0, Ad = null;
	function jd() {
		return K & 2 && Y !== 0 ? Y & -Y : P.T === null ? xt() : Pf();
	}
	function Md() {
		if (ld === 0) {
			if (!(Y & 536870912) || V) {
				var e = at;
				at <<= 1, !(at & 3932160) && (at = 262144), ld = e;
			} else ld = 536870912;
		}
		return e = Ao.current, e !== null && (e.flags |= 32), ld;
	}
	function Nd(e, t) {
		if (t != null) {
			var n = e.stateNode, r = n.ref;
			r === null && (r = n.ref = Pp(_i(e.memoizedProps, n))), Dd === null && (Dd = []), Dd.push(t.bind(null, r));
		}
	}
	function Pd(e, t, n) {
		(e === q && (X === 2 || X === 9) || e.cancelPendingCommit !== null) && (Vd(e, 0), Rd(e, Y, ld, !1)), mt(e, n), K & 2 && e === q || (e === q && (!(K & 2) && (sd |= n), ad === 4 && Rd(e, Y, ld, !1)), Ef(e));
	}
	function Fd(e, t, n) {
		if (K & 6) throw Error(i(327));
		var r = !n && !(t & 127) && (t & e.expiredLanes) === 0 || lt(e, t), a = r ? Yd(e, t) : qd(e, t, !0), o = r;
		do {
			if (a === 0) {
				nd && !r && Rd(e, t, 0, !1);
				break;
			}
			if (n = e.current.alternate, o && !Ld(n)) a = qd(e, t, !1), o = !1;
			else {
				if (a === 2) {
					if (o = t, e.errorRecoveryDisabledLanes & o) var s = 0;
					else s = e.pendingLanes & -536870913, s = s === 0 ? s & 536870912 ? 536870912 : 0 : s;
					if (s !== 0) {
						t = s;
						e: {
							var c = e;
							a = dd;
							var l = c.current.memoizedState.isDehydrated;
							if (l && (Vd(c, s).flags |= 256), s = qd(c, s, !1), s !== 2 && s !== 6) {
								if (rd && !l) {
									c.errorRecoveryDisabledLanes |= o, sd |= o, a = 4;
									break e;
								}
								o = fd, fd = a, o !== null && (fd === null ? fd = o : fd.push.apply(fd, o));
							}
							a = s;
						}
						if (o = !1, a !== 2) continue;
					}
				}
				if (a === 1) {
					Vd(e, 0), Rd(e, t, 0, !0);
					break;
				}
				e: {
					switch (r = e, o = a, o) {
						case 0:
						case 1: throw Error(i(345));
						case 4: if ((t & 4194048) !== t && (t & 62914560) !== t) break;
						case 6:
							Rd(r, t, ld, !td);
							break e;
						case 2:
							fd = null;
							break;
						case 3:
						case 5: break;
						default: throw Error(i(329));
					}
					if ((t & 62914560) === t && (a = md + 300 - He(), 10 < a)) {
						if (Rd(r, t, ld, !td), ct(r, 0, !0) !== 0) break e;
						Sd = t, r.timeoutHandle = gp(Id.bind(null, r, n, fd, _d, pd, t, ld, sd, ud, td, o, "Throttled", -0, 0), a);
						break e;
					}
					Id(r, n, fd, _d, pd, t, ld, sd, ud, td, o, null, -0, 0);
				}
				break;
			}
		} while (1);
		Ef(e);
	}
	function Id(e, t, n, r, i, a, o, s, c, l, u, d, f, p) {
		e.timeoutHandle = -1;
		var m = t.subtreeFlags, h = (a & 335544064) === a;
		d = null, (h || m & 8192 || (m & 16785408) == 16785408) && (d = {
			stylesheets: null,
			count: 0,
			imgCount: 0,
			imgBytes: 0,
			suspenseyImages: [],
			waitingForImages: !0,
			waitingForViewTransition: !1,
			unsuspend: yn
		}, Bl = null, Ku(t, a, d), h && (m = d, h = e.containerInfo, h = (h.nodeType === 9 ? h : h.ownerDocument).__reactViewTransition, h != null && (m.count++, m.waitingForViewTransition = !0, m = nh.bind(m), h.finished.then(m, m))), m = (a & 62914560) === a ? md - He() : (a & 4194048) === a ? hd - He() : 0, m = eh(d, m), m !== null) ? (Sd = a, e.cancelPendingCommit = m(nf.bind(null, e, t, a, n, r, i, o, s, c, l, u, d, null, f, p)), Rd(e, a, o, !l)) : nf(e, t, a, n, r, i, o, s, c, l, u, d);
	}
	function Ld(e) {
		for (var t = e;;) {
			var n = t.tag;
			if ((n === 0 || n === 11 || n === 15) && t.flags & 16384 && (n = t.updateQueue, n !== null && (n = n.stores, n !== null))) for (var r = 0; r < n.length; r++) {
				var i = n[r], a = i.getSnapshot;
				i = i.value;
				try {
					if (!Vr(a(), i)) return !1;
				} catch {
					return !1;
				}
			}
			if (n = t.child, t.subtreeFlags & 16384 && n !== null) n.return = t, t = n;
			else {
				if (t === e) break;
				for (; t.sibling === null;) {
					if (t.return === null || t.return === e) return !0;
					t = t.return;
				}
				t.sibling.return = t.return, t = t.sibling;
			}
		}
		return !0;
	}
	function Rd(e, t, n, r) {
		t = ut(e, t), t &= ~cd, t &= ~sd, e.suspendedLanes |= t, e.pingedLanes &= ~t, r && (e.warmLanes |= t), r = e.expirationTimes;
		for (var i = t; 0 < i;) {
			var a = 31 - et(i), o = 1 << a;
			r[a] = -1, i &= ~o;
		}
		n !== 0 && gt(e, n, t);
	}
	function zd() {
		return K & 6 ? !0 : (Df(0, !1), !1);
	}
	function Bd() {
		if (J !== null) {
			if (X === 0) var e = J.return;
			else e = J, ga = ha = null, is(e), io = null, ao = 0, e = J;
			for (; e !== null;) bl(e.alternate, e), e = e.return;
			J = null;
		}
	}
	function Vd(e, t) {
		var n = e.timeoutHandle;
		return n !== -1 && (e.timeoutHandle = -1, _p(n)), n = e.cancelPendingCommit, n !== null && (e.cancelPendingCommit = null, n()), Sd = 0, Bd(), q = e, J = n = Pi(e.current, null), Y = t, X = 0, ed = null, td = !1, nd = lt(e, t), rd = !1, ud = ld = cd = sd = od = ad = 0, fd = dd = null, pd = !1, id = ut(e, t), wi(), n;
	}
	function Hd(e, t) {
		H = null, P.H = mc, t === Ja || t === Xa ? (t = no(), X = 3) : t === Ya ? (t = no(), X = 4) : X = t === Mc ? 8 : typeof t == "object" && t && typeof t.then == "function" ? 6 : 1, ed = t, J === null && (ad = 1, Ec(e, Hi(t, e.current)));
	}
	function Ud() {
		var e = Ao.current;
		return e === null ? !0 : (Y & 4194048) === Y ? jo === null : (Y & 62914560) === Y || Y & 536870912 ? e === jo : !1;
	}
	function Wd() {
		var e = P.H;
		return P.H = mc, e === null ? mc : e;
	}
	function Gd() {
		var e = P.A;
		return P.A = Qu, e;
	}
	function Kd() {
		ad = 4, td || (Y & 4194048) !== Y && Ao.current !== null || (nd = !0), !(od & 0x7ffffff) && !(sd & 0x7ffffff) || q === null || Rd(q, Y, ld, !1);
	}
	function qd(e, t, n) {
		var r = K;
		K |= 2;
		var i = Wd(), a = Gd();
		(q !== e || Y !== t) && (_d = null, Vd(e, t)), t = !1;
		var o = ad;
		e: do
			try {
				if (X !== 0 && J !== null) {
					var s = J, c = ed;
					switch (X) {
						case 8:
							Bd(), o = 6;
							break e;
						case 3:
						case 2:
						case 9:
						case 6:
							Ao.current === null && (t = !0);
							var l = X;
							if (X = 0, ed = null, $d(e, s, c, l), n && nd) {
								o = 0;
								break e;
							}
							break;
						default: l = X, X = 0, ed = null, $d(e, s, c, l);
					}
				}
				Jd(), o = ad;
				break;
			} catch (t) {
				Hd(e, t);
			}
		while (1);
		return t && e.shellSuspendCounter++, ga = ha = null, K = r, P.H = i, P.A = a, J === null && (q = null, Y = 0, wi()), o;
	}
	function Jd() {
		for (; J !== null;) Zd(J);
	}
	function Yd(e, t) {
		var n = K;
		K |= 2;
		var r = Wd(), a = Gd();
		q !== e || Y !== t ? (_d = null, gd = He() + 500, Vd(e, t)) : nd = lt(e, t);
		e: do
			try {
				if (X !== 0 && J !== null) {
					t = J;
					var o = ed;
					t: switch (X) {
						case 1:
							X = 0, ed = null, $d(e, t, o, 1);
							break;
						case 2:
						case 9:
							if (Qa(o)) {
								X = 0, ed = null, Qd(t);
								break;
							}
							t = function() {
								X !== 2 && X !== 9 || q !== e || (X = 7), Ef(e);
							}, o.then(t, t);
							break e;
						case 3:
							X = 7;
							break e;
						case 4:
							X = 5;
							break e;
						case 7:
							Qa(o) ? (X = 0, ed = null, Qd(t)) : (X = 0, ed = null, $d(e, t, o, 7));
							break;
						case 5:
							var s = null;
							switch (J.tag) {
								case 26: s = J.memoizedState;
								case 5:
								case 27:
									var c = J;
									if (s ? Ym(s) : c.stateNode.complete) {
										X = 0, ed = null;
										var l = c.sibling;
										if (l !== null) J = l;
										else {
											var u = c.return;
											u === null ? J = null : (J = u, ef(u));
										}
										break t;
									}
							}
							X = 0, ed = null, $d(e, t, o, 5);
							break;
						case 6:
							X = 0, ed = null, $d(e, t, o, 6);
							break;
						case 8:
							Bd(), ad = 6;
							break e;
						default: throw Error(i(462));
					}
				}
				Xd();
				break;
			} catch (t) {
				Hd(e, t);
			}
		while (1);
		return ga = ha = null, P.H = r, P.A = a, K = n, J === null ? (q = null, Y = 0, wi(), ad) : 0;
	}
	function Xd() {
		for (; J !== null && !Be();) Zd(J);
	}
	function Zd(e) {
		var t = fl(e.alternate, e, id);
		e.memoizedProps = e.pendingProps, t === null ? ef(e) : J = t;
	}
	function Qd(e) {
		var t = e, n = t.alternate;
		switch (t.tag) {
			case 15:
			case 0:
				t = Kc(n, t, t.pendingProps, t.type, void 0, Y);
				break;
			case 11:
				t = Kc(n, t, t.pendingProps, t.type.render, t.ref, Y);
				break;
			case 5:
				is(t);
				var r = t;
				r === ra && (V ? (la(r), r.tag === 5 && r.stateNode != null && (B = r.stateNode)) : (la(r), V = !0));
			default: bl(n, t), t = J = Fi(t, id), t = fl(n, t, id);
		}
		e.memoizedProps = e.pendingProps, t === null ? ef(e) : J = t;
	}
	function $d(e, t, n, r) {
		ga = ha = null, is(t), io = null, ao = 0;
		var i = t.return;
		try {
			if (jc(e, i, t, n, Y)) {
				ad = 1, Ec(e, Hi(n, e.current)), J = null;
				return;
			}
		} catch (t) {
			if (i !== null) throw J = i, t;
			ad = 1, Ec(e, Hi(n, e.current)), J = null;
			return;
		}
		t.flags & 32768 ? (V || r === 1 ? e = !0 : nd || Y & 536870912 ? e = !1 : (td = e = !0, (r === 2 || r === 9 || r === 3 || r === 6) && (r = Ao.current, r !== null && r.tag === 13 && (r.flags |= 16384))), tf(t, e)) : ef(t);
	}
	function ef(e) {
		var t = e;
		do {
			if (t.flags & 32768) {
				tf(t, td);
				return;
			}
			e = t.return;
			var n = vl(t.alternate, t, id);
			if (n !== null) {
				J = n;
				return;
			}
			if (t = t.sibling, t !== null) {
				J = t;
				return;
			}
			J = t = e;
		} while (t !== null);
		ad === 0 && (ad = 5);
	}
	function tf(e, t) {
		do {
			var n = yl(e.alternate, e);
			if (n !== null) {
				n.flags &= 32767, J = n;
				return;
			}
			if (n = e.return, n !== null && (n.flags |= 32768, n.subtreeFlags = 0, n.deletions = null), !t && (e = e.sibling, e !== null)) {
				J = e;
				return;
			}
			J = e = n;
		} while (e !== null);
		ad = 6, J = null;
	}
	function nf(e, t, n, r, a, o, s, c, l, u, d, f) {
		e.cancelPendingCommit = null;
		do
			df();
		while (yd !== 0);
		if (K & 6) throw Error(i(327));
		if (t !== null) {
			if (t === e.current) throw Error(i(177));
			e === q && (J = q = null, Y = 0), xd = t, bd = e, Sd = n, wd = a, Td = r, rf(e, t, n, s, c, l, f);
		}
	}
	function rf(e, t, n, r, i, a, o) {
		var s = t.lanes | t.childLanes;
		if (Cd = s, s |= Ci, ht(e, n, s, r, i, a), Dd = null, (n & 335544064) === n ? (Od = Fa(e), r = 10262) : (Od = null, r = 10256), (t.subtreeFlags & r) !== 0 || (t.flags & r) !== 0 ? (e.callbackNode = null, e.callbackPriority = 0, yf(Ke, function() {
			return ff(), null;
		})) : (e.callbackNode = null, e.callbackPriority = 0), zl = !1, r = !!(t.flags & 13878), t.subtreeFlags & 13878 || r) {
			r = P.T, P.T = null, i = F.p, F.p = 2, a = K, K |= 4;
			try {
				pu(e, t, n);
			} finally {
				K = a, F.p = i, P.T = r;
			}
		}
		yd = 1, zl ? Ed = Mp(o, e.containerInfo, Od, sf, cf, of, lf, ff, af, null, null) : (sf(), cf(), lf());
	}
	function af(e) {
		yd !== 0 && (0, bd.onRecoverableError)(e, { componentStack: null });
	}
	function of() {
		yd === 3 && (yd = 0, Pu(xd, bd), yd = 4);
	}
	function sf() {
		if (yd === 1) {
			yd = 0;
			var e = bd, t = xd, n = Sd, r = !!(t.flags & 13878);
			if (t.subtreeFlags & 13878 || r) {
				r = P.T, P.T = null;
				var i = F.p;
				F.p = 2;
				var a = K;
				K |= 4;
				try {
					uu = du = !1, Au(t, e, n), n = cp;
					var o = qr(e.containerInfo), s = n.focusedElem, c = n.selectionRange;
					if (o !== s && s && s.ownerDocument && Kr(s.ownerDocument.documentElement, s)) {
						if (c !== null && Jr(s)) {
							var l = c.start, u = c.end;
							if (u === void 0 && (u = l), "selectionStart" in s) s.selectionStart = l, s.selectionEnd = Math.min(u, s.value.length);
							else {
								var d = s.ownerDocument || document, f = d && d.defaultView || window;
								if (f.getSelection) {
									var p = f.getSelection(), m = s.textContent.length, h = Math.min(c.start, m), g = c.end === void 0 ? h : Math.min(c.end, m);
									!p.extend && h > g && (o = g, g = h, h = o);
									var _ = Gr(s, h), v = Gr(s, g);
									if (_ && v && (p.rangeCount !== 1 || p.anchorNode !== _.node || p.anchorOffset !== _.offset || p.focusNode !== v.node || p.focusOffset !== v.offset)) {
										var y = d.createRange();
										y.setStart(_.node, _.offset), p.removeAllRanges(), h > g ? (p.addRange(y), p.extend(v.node, v.offset)) : (y.setEnd(v.node, v.offset), p.addRange(y));
									}
								}
							}
						}
						for (d = [], p = s; p = p.parentNode;) p.nodeType === 1 && d.push({
							element: p,
							left: p.scrollLeft,
							top: p.scrollTop
						});
						for (typeof s.focus == "function" && s.focus(), s = 0; s < d.length; s++) {
							var b = d[s];
							b.element.scrollLeft = b.left, b.element.scrollTop = b.top;
						}
					}
					gh = !!sp, cp = sp = null;
				} finally {
					K = a, F.p = i, P.T = r;
				}
			}
			e.current = t, yd = 2;
		}
	}
	function cf() {
		if (yd === 2) {
			yd = 0;
			var e = bd, t = xd, n = !!(t.flags & 8772);
			if (t.subtreeFlags & 8772 || n) {
				n = P.T, P.T = null;
				var r = F.p;
				F.p = 2;
				var i = K;
				K |= 4;
				try {
					hu(e, t.alternate, t);
				} finally {
					K = i, F.p = r, P.T = n;
				}
			}
			yd = 3;
		}
	}
	function lf() {
		if (yd === 4 || yd === 3) {
			yd = 0;
			var e = Ed;
			Ed = null, Ve();
			var t = bd, n = xd, r = Sd, i = Td, a = (r & 335544064) === r ? 10262 : 10256;
			if ((n.subtreeFlags & a) !== 0 || (n.flags & a) !== 0 ? yd = 5 : (yd = 0, xd = bd = null, uf(t, t.pendingLanes)), a = t.pendingLanes, a === 0 && (vd = null), bt(r), n = n.stateNode, Qe && typeof Qe.onCommitFiberRoot == "function") try {
				Qe.onCommitFiberRoot(Ze, n, void 0, (n.current.flags & 128) == 128);
			} catch {}
			if (i !== null) {
				n = P.T, a = F.p, F.p = 2, P.T = null;
				try {
					for (var o = t.onRecoverableError, s = 0; s < i.length; s++) {
						var c = i[s];
						o(c.value, { componentStack: c.stack });
					}
				} finally {
					P.T = n, F.p = a;
				}
			}
			if (i = Dd, o = Od, Od = null, i !== null && (Dd = null, o === null && (o = []), e !== null)) for (c = 0; c < i.length; c++) n = (0, i[c])(o), n !== void 0 && e.finished.finally(n);
			Sd & 3 && df(), Ef(t), a = t.pendingLanes, r & 261930 && a & 42 ? t === Ad ? kd++ : (kd = 0, Ad = t) : (kd = 0, Ad = null), Df(0, !1);
		}
	}
	function uf(e, t) {
		(e.pooledCacheLanes &= t) === 0 && (t = e.pooledCache, t != null && (e.pooledCache = null, Ma(t)));
	}
	function df() {
		return Ed !== null && (Ed.skipTransition(), Ed = null), sf(), cf(), lf(), ff();
	}
	function ff() {
		if (yd !== 5) return !1;
		var e = bd, t = Cd;
		Cd = 0;
		var n = bt(Sd), r = P.T, a = F.p;
		try {
			F.p = 32 > n ? 32 : n, P.T = null, n = wd, wd = null;
			var o = bd, s = Sd;
			if (yd = 0, xd = bd = null, Sd = 0, K & 6) throw Error(i(331));
			var c = K;
			if (K |= 4, Yu(o.current), Vu(o, o.current, s, n), K = c, Df(0, !1), Qe && typeof Qe.onPostCommitFiberRoot == "function") try {
				Qe.onPostCommitFiberRoot(Ze, o);
			} catch {}
			return !0;
		} finally {
			F.p = a, P.T = r, uf(e, t);
		}
	}
	function pf(e, t, n) {
		t = Hi(n, t), t = Oc(e.stateNode, t, 2), e = _o(e, t, 2), e !== null && (mt(e, 2), Ef(e));
	}
	function Z(e, t, n) {
		if (e.tag === 3) pf(e, e, n);
		else for (; t !== null;) {
			if (t.tag === 3) {
				pf(t, e, n);
				break;
			}
			if (t.tag === 1) {
				var r = t.stateNode;
				if (typeof t.type.getDerivedStateFromError == "function" || typeof r.componentDidCatch == "function" && (vd === null || !vd.has(r))) {
					e = Hi(n, e), n = kc(2), r = _o(t, n, 2), r !== null && (Ac(n, r, t, e), mt(r, 2), Ef(r));
					break;
				}
			}
			t = t.return;
		}
	}
	function mf(e, t, n) {
		var r = e.pingCache;
		if (r === null) {
			r = e.pingCache = new $u();
			var i = /* @__PURE__ */ new Set();
			r.set(t, i);
		} else i = r.get(t), i === void 0 && (i = /* @__PURE__ */ new Set(), r.set(t, i));
		i.has(n) || (rd = !0, i.add(n), e = hf.bind(null, e, t, n), t.then(e, e));
	}
	function hf(e, t, n) {
		var r = e.pingCache;
		r !== null && r.delete(t), e.pingedLanes |= e.suspendedLanes & n, e.warmLanes &= ~n, q === e && (Y & n) === n && (ad === 4 || ad === 3 && (Y & 62914560) === Y && 300 > He() - md ? K & 2 ? cd |= n : Vd(e, 0) : cd |= n, ud === Y && (ud = 0)), Ef(e);
	}
	function gf(e, t) {
		t === 0 && (t = ft()), e = Di(e, t), e !== null && (mt(e, t), Ef(e));
	}
	function _f(e) {
		var t = e.memoizedState, n = 0;
		t !== null && (n = t.retryLane), gf(e, n);
	}
	function vf(e, t) {
		var n = 0;
		switch (e.tag) {
			case 31:
			case 13:
				var r = e.stateNode, a = e.memoizedState;
				a !== null && (n = a.retryLane);
				break;
			case 19:
				r = e.stateNode;
				break;
			case 22:
				r = e.stateNode._retryCache;
				break;
			default: throw Error(i(314));
		}
		r !== null && r.delete(t), gf(e, n);
	}
	function yf(e, t) {
		return Re(e, t);
	}
	var bf = null, xf = null, Sf = !1, Cf = !1, wf = !1, Tf = 0;
	function Ef(e) {
		e !== xf && e.next === null && (xf === null ? bf = xf = e : xf = xf.next = e), Cf = !0, Sf || (Sf = !0, Nf());
	}
	function Df(e, t) {
		if (!wf && Cf) {
			wf = !0;
			do
				for (var n = !1, r = bf; r !== null;) {
					if (!t) {
						if (e !== 0) {
							var i = r.pendingLanes;
							if (i === 0) var a = 0;
							else {
								var o = r.suspendedLanes, s = r.pingedLanes;
								a = (1 << 31 - et(42 | e) + 1) - 1, a &= i & ~(o & ~s), a = a & 0xc000095 ? a & 0xc000095 | 1 : a ? a | 2 : 0;
							}
							a !== 0 && (n = !0, Mf(r, a));
						} else a = Y, a = ct(r, r === q ? a : 0, r.cancelPendingCommit !== null || r.timeoutHandle !== -1), !(a & 3) || lt(r, a) || (n = !0, Mf(r, a));
					}
					r = r.next;
				}
			while (n);
			wf = !1;
		}
	}
	function Of() {
		kf();
	}
	function kf() {
		Cf = Sf = !1;
		var e = 0;
		Tf !== 0 && hp() && (e = Tf);
		for (var t = He(), n = null, r = bf; r !== null;) {
			var i = r.next, a = Af(r, t);
			a === 0 ? (r.next = null, n === null ? bf = i : n.next = i, i === null && (xf = n)) : (n = r, (e !== 0 || a & 3) && (Cf = !0)), r = i;
		}
		yd !== 0 && yd !== 5 || Df(e, !1), Tf !== 0 && (Tf = 0);
	}
	function Af(e, t) {
		for (var n = e.suspendedLanes, r = e.pingedLanes, i = e.expirationTimes, a = e.pendingLanes & -62914561; 0 < a;) {
			var o = 31 - et(a), s = 1 << o, c = i[o];
			c === -1 ? ((s & n) === 0 || (s & r) !== 0) && (i[o] = dt(s, t)) : c <= t && (e.expiredLanes |= s), a &= ~s;
		}
		if (t = q, n = Y, n = ct(e, e === t ? n : 0, e.cancelPendingCommit !== null || e.timeoutHandle !== -1), r = e.callbackNode, n === 0 || e === t && (X === 2 || X === 9) || e.cancelPendingCommit !== null) return r !== null && r !== null && ze(r), e.callbackNode = null, e.callbackPriority = 0;
		if (!(n & 3) || lt(e, n)) {
			if (t = n & -n, t === e.callbackPriority) return t;
			switch (r !== null && ze(r), bt(n)) {
				case 2:
				case 8:
					n = Ge;
					break;
				case 32:
					n = Ke;
					break;
				case 268435456:
					n = Je;
					break;
				default: n = Ke;
			}
			return r = jf.bind(null, e), n = Re(n, r), e.callbackPriority = t, e.callbackNode = n, t;
		}
		return r !== null && r !== null && ze(r), e.callbackPriority = 2, e.callbackNode = null, 2;
	}
	function jf(e, t) {
		if (yd !== 0 && yd !== 5) return e.callbackNode = null, e.callbackPriority = 0, null;
		var n = e.callbackNode;
		if (df() && e.callbackNode !== n) return null;
		var r = Y;
		return r = ct(e, e === q ? r : 0, e.cancelPendingCommit !== null || e.timeoutHandle !== -1), r === 0 ? null : (Fd(e, r, t), Af(e, He()), e.callbackNode != null && e.callbackNode === n ? jf.bind(null, e) : null);
	}
	function Mf(e, t) {
		if (df()) return null;
		Fd(e, t, !0);
	}
	function Nf() {
		bp(function() {
			K & 6 ? Re(We, Of) : kf();
		});
	}
	function Pf() {
		if (Tf === 0) {
			var e = Ra;
			e === 0 && (e = it, it <<= 1, !(it & 261888) && (it = 256)), Tf = e;
		}
		return Tf;
	}
	function Ff(e) {
		return e == null || typeof e == "symbol" || typeof e == "boolean" ? null : typeof e == "function" ? e : vn(e);
	}
	function If(e, t, n, r, i) {
		if (t === "submit" && n && n.stateNode === i) {
			var a = Ff((i[Tt] || null).action), o = r.submitter;
			o && (t = (t = o[Tt] || null) ? Ff(t.formAction) : o.getAttribute("formAction"), t !== null && (a = t, o = null));
			var s = new Bn("action", "action", null, r, i);
			e.push({
				event: s,
				listeners: [{
					instance: null,
					listener: function() {
						if (r.defaultPrevented) {
							if (Tf !== 0) {
								var e = new FormData(i, o);
								ec(n, {
									pending: !0,
									data: e,
									method: i.method,
									action: a
								}, null, e);
							}
						} else typeof a == "function" && (s.preventDefault(), e = new FormData(i, o), ec(n, {
							pending: !0,
							data: e,
							method: i.method,
							action: a
						}, a, e));
					},
					currentTarget: i
				}]
			});
		}
	}
	for (var Lf = 0; Lf < mi.length; Lf++) {
		var Rf = mi[Lf];
		hi(Rf.toLowerCase(), "on" + (Rf[0].toUpperCase() + Rf.slice(1)));
	}
	hi(oi, "onAnimationEnd"), hi(si, "onAnimationIteration"), hi(ci, "onAnimationStart"), hi("dblclick", "onDoubleClick"), hi("focusin", "onFocus"), hi("focusout", "onBlur"), hi(li, "onTransitionRun"), hi(ui, "onTransitionStart"), hi(di, "onTransitionCancel"), hi(fi, "onTransitionEnd"), Ut("onMouseEnter", ["mouseout", "mouseover"]), Ut("onMouseLeave", ["mouseout", "mouseover"]), Ut("onPointerEnter", ["pointerout", "pointerover"]), Ut("onPointerLeave", ["pointerout", "pointerover"]), Ht("onChange", "change click focusin focusout input keydown keyup selectionchange".split(" ")), Ht("onSelect", "focusout contextmenu dragend focusin keydown keyup mousedown mouseup selectionchange".split(" ")), Ht("onBeforeInput", [
		"compositionend",
		"keypress",
		"textInput",
		"paste"
	]), Ht("onCompositionEnd", "compositionend focusout keydown keypress keyup mousedown".split(" ")), Ht("onCompositionStart", "compositionstart focusout keydown keypress keyup mousedown".split(" ")), Ht("onCompositionUpdate", "compositionupdate focusout keydown keypress keyup mousedown".split(" "));
	var zf = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange resize seeked seeking stalled suspend timeupdate volumechange waiting".split(" "), Bf = new Set("beforetoggle cancel close invalid load scroll scrollend toggle".split(" ").concat(zf));
	function Vf(e, t) {
		t = !!(t & 4);
		for (var n = 0; n < e.length; n++) {
			var r = e[n], i = r.event;
			r = r.listeners;
			e: {
				var a = void 0;
				if (t) for (var o = r.length - 1; 0 <= o; o--) {
					var s = r[o], c = s.instance, l = s.currentTarget;
					if (s = s.listener, c !== a && i.isPropagationStopped()) break e;
					a = s, i.currentTarget = l;
					try {
						a(i);
					} catch (e) {
						bi(e);
					}
					i.currentTarget = null, a = c;
				}
				else for (o = 0; o < r.length; o++) {
					if (s = r[o], c = s.instance, l = s.currentTarget, s = s.listener, c !== a && i.isPropagationStopped()) break e;
					a = s, i.currentTarget = l;
					try {
						a(i);
					} catch (e) {
						bi(e);
					}
					i.currentTarget = null, a = c;
				}
			}
		}
	}
	function Q(e, t) {
		var n = t[Dt];
		n === void 0 && (n = t[Dt] = /* @__PURE__ */ new Set());
		var r = e + "__bubble";
		n.has(r) || (Gf(t, e, 2, !1), n.add(r));
	}
	function Hf(e, t, n) {
		var r = 0;
		t && (r |= 4), Gf(n, e, r, t);
	}
	var Uf = "_reactListening" + Math.random().toString(36).slice(2);
	function Wf(e) {
		if (!e[Uf]) {
			e[Uf] = !0, Bt.forEach(function(t) {
				t !== "selectionchange" && (Bf.has(t) || Hf(t, !1, e), Hf(t, !0, e));
			});
			var t = e.nodeType === 9 ? e : e.ownerDocument;
			t === null || t[Uf] || (t[Uf] = !0, Hf("selectionchange", !1, t));
		}
	}
	function Gf(e, t, n, r) {
		switch (Ch(t)) {
			case 2:
				var i = _h;
				break;
			case 8:
				i = vh;
				break;
			default: i = yh;
		}
		n = i.bind(null, t, n, e), i = void 0, !kn || t !== "touchstart" && t !== "touchmove" && t !== "wheel" || (i = !0), r ? i === void 0 ? e.addEventListener(t, n, !0) : e.addEventListener(t, n, {
			capture: !0,
			passive: i
		}) : i === void 0 ? e.addEventListener(t, n, !1) : e.addEventListener(t, n, { passive: i });
	}
	function Kf(e, t, n, r, i) {
		var a = r;
		if (!(t & 1) && !(t & 2) && r !== null) e: for (;;) {
			if (r === null) return;
			var s = r.tag;
			if (s === 3 || s === 4) {
				var c = r.stateNode.containerInfo;
				if (c === i) break;
				if (s === 4) for (s = r.return; s !== null;) {
					var l = s.tag;
					if ((l === 3 || l === 4) && s.stateNode.containerInfo === i) return;
					s = s.return;
				}
				for (; c !== null;) {
					if (s = Pt(c), s === null) return;
					if (l = s.tag, l === 5 || l === 6 || l === 26 || l === 27) {
						r = a = s;
						continue e;
					}
					c = c.parentNode;
				}
			}
			r = r.return;
		}
		En(function() {
			var r = a, i = xn(n), s = [];
			e: {
				var c = pi.get(e);
				if (c !== void 0) {
					var l = Bn, u = e;
					switch (e) {
						case "keypress": if (Fn(n) === 0) break e;
						case "keydown":
						case "keyup":
							l = ir;
							break;
						case "focusin":
							u = "focus", l = Yn;
							break;
						case "focusout":
							u = "blur", l = Yn;
							break;
						case "beforeblur":
						case "afterblur":
							l = Yn;
							break;
						case "click": if (n.button === 2) break e;
						case "auxclick":
						case "dblclick":
						case "mousedown":
						case "mousemove":
						case "mouseup":
						case "mouseout":
						case "mouseover":
						case "contextmenu":
							l = qn;
							break;
						case "drag":
						case "dragend":
						case "dragenter":
						case "dragexit":
						case "dragleave":
						case "dragover":
						case "dragstart":
						case "drop":
							l = Jn;
							break;
						case "touchcancel":
						case "touchend":
						case "touchmove":
						case "touchstart":
							l = sr;
							break;
						case oi:
						case si:
						case ci:
							l = Xn;
							break;
						case fi:
							l = cr;
							break;
						case "scroll":
						case "scrollend":
							l = Hn;
							break;
						case "wheel":
							l = lr;
							break;
						case "copy":
						case "cut":
						case "paste":
							l = Zn;
							break;
						case "gotpointercapture":
						case "lostpointercapture":
						case "pointercancel":
						case "pointerdown":
						case "pointermove":
						case "pointerout":
						case "pointerover":
						case "pointerup":
							l = ar;
							break;
						case "submit":
							l = or;
							break;
						case "toggle":
						case "beforetoggle": l = ur;
					}
					var d = !!(t & 4), f = !d && (e === "scroll" || e === "scrollend"), p = d ? c === null ? null : c + "Capture" : c;
					d = [];
					for (var m = r, h; m !== null;) {
						var g = m;
						if (h = g.stateNode, g = g.tag, g !== 5 && g !== 26 && g !== 27 || h === null || p === null || (g = Dn(m, p), g != null && d.push(qf(m, g, h))), f) break;
						m = m.return;
					}
					0 < d.length && (c = new l(c, u, null, n, i), s.push({
						event: c,
						listeners: d
					}));
				}
			}
			if (!(t & 7)) {
				e: {
					if (l = e === "mouseover" || e === "pointerover", c = e === "mouseout" || e === "pointerout", l && n !== bn && (u = n.relatedTarget || n.fromElement) && (Pt(u) || u[Et])) break e;
					(c || l) && (u = i.window === i ? i : (l = i.ownerDocument) ? l.defaultView || l.parentWindow : window, c ? (l = n.relatedTarget || n.toElement, c = r, l = l ? Pt(l) : null, l !== null && (f = o(l), d = l.tag, l !== f || d !== 5 && d !== 27 && d !== 6) && (l = null)) : (c = null, l = r), c !== l && (d = qn, g = "onMouseLeave", p = "onMouseEnter", m = "mouse", (e === "pointerout" || e === "pointerover") && (d = ar, g = "onPointerLeave", p = "onPointerEnter", m = "pointer"), f = c == null ? u : It(c), h = l == null ? u : It(l), u = new d(g, m + "leave", c, n, i), u.target = f, u.relatedTarget = h, g = null, Pt(i) === r && (d = new d(p, m + "enter", l, n, i), d.target = h, d.relatedTarget = f, g = d), f = g, d = c && l ? te(c, l, Yf) : null, c !== null && Xf(s, u, c, d, !1), l !== null && f !== null && Xf(s, f, l, d, !0)));
				}
				e: {
					if (c = r ? It(r) : window, l = c.nodeName && c.nodeName.toLowerCase(), l === "select" || l === "input" && c.type === "file") var _ = kr;
					else if (Cr(c)) {
						if (Ar) _ = zr;
						else {
							_ = Lr;
							var v = Ir;
						}
					} else l = c.nodeName, !l || l.toLowerCase() !== "input" || c.type !== "checkbox" && c.type !== "radio" ? r && hn(r.elementType) && (_ = kr) : _ = Rr;
					if (_ &&= _(e, r)) {
						wr(s, _, n, i);
						break e;
					}
					v && v(e, c, r);
				}
				switch (v = r ? It(r) : window, e) {
					case "focusin":
						(Cr(v) || v.contentEditable === "true") && (Xr = v, Zr = r, Qr = null);
						break;
					case "focusout":
						Qr = Zr = Xr = null;
						break;
					case "mousedown":
						$r = !0;
						break;
					case "contextmenu":
					case "mouseup":
					case "dragend":
						$r = !1, ei(s, n, i);
						break;
					case "selectionchange": if (Yr) break;
					case "keydown":
					case "keyup": ei(s, n, i);
				}
				var y;
				if (z) e: {
					switch (e) {
						case "compositionstart":
							var b = "onCompositionStart";
							break e;
						case "compositionend":
							b = "onCompositionEnd";
							break e;
						case "compositionupdate":
							b = "onCompositionUpdate";
							break e;
					}
					b = void 0;
				}
				else yr ? _r(e, n) && (b = "onCompositionEnd") : e === "keydown" && n.keyCode === 229 && (b = "onCompositionStart");
				b && (mr && n.locale !== "ko" && (yr || b !== "onCompositionStart" ? b === "onCompositionEnd" && yr && (y = Pn()) : (jn = i, Mn = "value" in jn ? jn.value : jn.textContent, yr = !0)), v = Jf(r, b), 0 < v.length && (b = new Qn(b, e, null, n, i), s.push({
					event: b,
					listeners: v
				}), y ? b.data = y : (y = vr(n), y !== null && (b.data = y)))), (y = pr ? br(e, n) : xr(e, n)) && (b = Jf(r, "onBeforeInput"), 0 < b.length && (v = new Qn("onBeforeInput", "beforeinput", null, n, i), s.push({
					event: v,
					listeners: b
				}), v.data = y)), If(s, e, r, n, i);
			}
			Vf(s, t);
		});
	}
	function qf(e, t, n) {
		return {
			instance: e,
			listener: t,
			currentTarget: n
		};
	}
	function Jf(e, t) {
		for (var n = t + "Capture", r = []; e !== null;) {
			var i = e, a = i.stateNode;
			if (i = i.tag, i !== 5 && i !== 26 && i !== 27 || a === null || (i = Dn(e, n), i != null && r.unshift(qf(e, i, a)), i = Dn(e, t), i != null && r.push(qf(e, i, a))), e.tag === 3) return r;
			e = e.return;
		}
		return [];
	}
	function Yf(e) {
		if (e === null) return null;
		do
			e = e.return;
		while (e && e.tag !== 5 && e.tag !== 27);
		return e || null;
	}
	function Xf(e, t, n, r, i) {
		for (var a = t._reactName, o = []; n !== null && n !== r;) {
			var s = n, c = s.alternate, l = s.stateNode;
			if (s = s.tag, c !== null && c === r) break;
			s !== 5 && s !== 26 && s !== 27 || l === null || (c = l, i ? (l = Dn(n, a), l != null && o.unshift(qf(n, l, c))) : i || (l = Dn(n, a), l != null && o.push(qf(n, l, c)))), n = n.return;
		}
		o.length !== 0 && e.push({
			event: t,
			listeners: o
		});
	}
	var Zf = /\r\n?/g, Qf = /\u0000|\uFFFD/g;
	function $f(e) {
		return (typeof e == "string" ? e : "" + e).replace(Zf, "\n").replace(Qf, "");
	}
	function ep(e, t) {
		return t = $f(t), $f(e) === t;
	}
	function $(e, t, n, r, a, o) {
		switch (n) {
			case "children":
				if (typeof r == "string") t === "body" || t === "textarea" && r === "" || dn(e, r);
				else if (typeof r == "number" || typeof r == "bigint") t !== "body" && dn(e, "" + r);
				else return;
				break;
			case "className":
				Xt(e, "class", r);
				break;
			case "tabIndex":
				Xt(e, "tabindex", r);
				break;
			case "dir":
			case "role":
			case "viewBox":
			case "width":
			case "height":
				Xt(e, n, r);
				break;
			case "style":
				mn(e, r, o);
				return;
			case "data": if (t !== "object") {
				Xt(e, "data", r);
				break;
			}
			case "src":
			case "href":
				if (r === "" && (t !== "a" || n !== "href") || r == null || typeof r == "function" || typeof r == "symbol" || typeof r == "boolean") {
					e.removeAttribute(n);
					break;
				}
				r = vn(r), e.setAttribute(n, r);
				break;
			case "action":
			case "formAction":
				if (typeof r == "function") {
					e.setAttribute(n, "javascript:throw new Error('A React form was unexpectedly submitted. If you called form.submit() manually, consider using form.requestSubmit() instead. If you\\'re trying to use event.stopPropagation() in a submit event handler, consider also calling event.preventDefault().')");
					break;
				}
				if (typeof o == "function" && (n === "formAction" ? (t !== "input" && $(e, t, "name", a.name, a, null), $(e, t, "formEncType", a.formEncType, a, null), $(e, t, "formMethod", a.formMethod, a, null), $(e, t, "formTarget", a.formTarget, a, null)) : ($(e, t, "encType", a.encType, a, null), $(e, t, "method", a.method, a, null), $(e, t, "target", a.target, a, null))), r == null || typeof r == "symbol" || typeof r == "boolean") {
					e.removeAttribute(n);
					break;
				}
				r = vn(r), e.setAttribute(n, r);
				break;
			case "onClick":
				r != null && (e.onclick = yn);
				return;
			case "onScroll":
				r != null && Q("scroll", e);
				return;
			case "onScrollEnd":
				r != null && Q("scrollend", e);
				return;
			case "dangerouslySetInnerHTML":
				if (r != null) {
					if (typeof r != "object" || !("__html" in r)) throw Error(i(61));
					if (n = r.__html, n != null) {
						if (a.children != null) throw Error(i(60));
						o?.__html !== n && (e.innerHTML = n);
					}
				}
				break;
			case "multiple":
				e.multiple = r && typeof r != "function" && typeof r != "symbol";
				break;
			case "muted":
				e.muted = r && typeof r != "function" && typeof r != "symbol";
				break;
			case "suppressContentEditableWarning":
			case "suppressHydrationWarning":
			case "defaultValue":
			case "defaultChecked":
			case "innerHTML":
			case "ref":
			case "autoFocus": break;
			case "xlinkHref":
				if (r == null || typeof r == "function" || typeof r == "boolean" || typeof r == "symbol") {
					e.removeAttribute("xlink:href");
					break;
				}
				n = vn(r), e.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", n);
				break;
			case "contentEditable":
			case "spellCheck":
			case "draggable":
			case "value":
			case "autoReverse":
			case "externalResourcesRequired":
			case "focusable":
			case "preserveAlpha":
				r != null && typeof r != "function" && typeof r != "symbol" ? e.setAttribute(n, r) : e.removeAttribute(n);
				break;
			case "inert":
			case "allowFullScreen":
			case "async":
			case "autoPlay":
			case "controls":
			case "credentialless":
			case "default":
			case "defer":
			case "disabled":
			case "disablePictureInPicture":
			case "disableRemotePlayback":
			case "formNoValidate":
			case "hidden":
			case "loop":
			case "noModule":
			case "noValidate":
			case "open":
			case "playsInline":
			case "readOnly":
			case "required":
			case "reversed":
			case "scoped":
			case "seamless":
			case "itemScope":
				r && typeof r != "function" && typeof r != "symbol" ? e.setAttribute(n, "") : e.removeAttribute(n);
				break;
			case "capture":
			case "download":
				!0 === r ? e.setAttribute(n, "") : !1 !== r && r != null && typeof r != "function" && typeof r != "symbol" ? e.setAttribute(n, r) : e.removeAttribute(n);
				break;
			case "cols":
			case "rows":
			case "size":
			case "span":
				r != null && typeof r != "function" && typeof r != "symbol" && !isNaN(r) && 1 <= r ? e.setAttribute(n, r) : e.removeAttribute(n);
				break;
			case "rowSpan":
			case "start":
				r == null || typeof r == "function" || typeof r == "symbol" || isNaN(r) ? e.removeAttribute(n) : e.setAttribute(n, r);
				break;
			case "popover":
				Q("beforetoggle", e), Q("toggle", e), Yt(e, "popover", r);
				break;
			case "xlinkActuate":
				Zt(e, "http://www.w3.org/1999/xlink", "xlink:actuate", r);
				break;
			case "xlinkArcrole":
				Zt(e, "http://www.w3.org/1999/xlink", "xlink:arcrole", r);
				break;
			case "xlinkRole":
				Zt(e, "http://www.w3.org/1999/xlink", "xlink:role", r);
				break;
			case "xlinkShow":
				Zt(e, "http://www.w3.org/1999/xlink", "xlink:show", r);
				break;
			case "xlinkTitle":
				Zt(e, "http://www.w3.org/1999/xlink", "xlink:title", r);
				break;
			case "xlinkType":
				Zt(e, "http://www.w3.org/1999/xlink", "xlink:type", r);
				break;
			case "xmlBase":
				Zt(e, "http://www.w3.org/XML/1998/namespace", "xml:base", r);
				break;
			case "xmlLang":
				Zt(e, "http://www.w3.org/XML/1998/namespace", "xml:lang", r);
				break;
			case "xmlSpace":
				Zt(e, "http://www.w3.org/XML/1998/namespace", "xml:space", r);
				break;
			case "is":
				Yt(e, "is", r);
				break;
			case "innerText":
			case "textContent": return;
			default: if (!(2 < n.length) || n[0] !== "o" && n[0] !== "O" || n[1] !== "n" && n[1] !== "N") n = gn.get(n) || n, Yt(e, n, r);
			else return;
		}
		L = !0;
	}
	function tp(e, t, n, r, a, o) {
		switch (n) {
			case "style":
				mn(e, r, o);
				return;
			case "dangerouslySetInnerHTML":
				if (r != null) {
					if (typeof r != "object" || !("__html" in r)) throw Error(i(61));
					if (n = r.__html, n != null) {
						if (a.children != null) throw Error(i(60));
						o?.__html !== n && (e.innerHTML = n);
					}
				}
				break;
			case "children":
				if (typeof r == "string") dn(e, r);
				else if (typeof r == "number" || typeof r == "bigint") dn(e, "" + r);
				else return;
				break;
			case "onScroll":
				r != null && Q("scroll", e);
				return;
			case "onScrollEnd":
				r != null && Q("scrollend", e);
				return;
			case "onClick":
				r != null && (e.onclick = yn);
				return;
			case "suppressContentEditableWarning":
			case "suppressHydrationWarning":
			case "innerHTML":
			case "ref":
			case "innerText":
			case "textContent": return;
			default:
				if (!Vt.hasOwnProperty(n)) e: {
					if (n[0] === "o" && n[1] === "n" && (a = n.endsWith("Capture"), o = n.slice(2, a ? n.length - 7 : void 0), t = e[Tt] || null, t = t == null ? null : t[n], typeof t == "function" && e.removeEventListener(o, t, a), typeof r == "function")) {
						typeof t != "function" && t !== null && (n in e ? e[n] = null : e.hasAttribute(n) && e.removeAttribute(n)), e.addEventListener(o, r, a);
						break e;
					}
					L = !0, n in e ? e[n] = r : !0 === r ? e.setAttribute(n, "") : Yt(e, n, r);
				}
				return;
		}
		L = !0;
	}
	function np(e, t, n) {
		switch (t) {
			case "div":
			case "span":
			case "svg":
			case "path":
			case "a":
			case "g":
			case "p":
			case "li": break;
			case "img":
				Q("error", e), Q("load", e);
				var r = !1, a = !1, o;
				for (o in n) if (n.hasOwnProperty(o)) {
					var s = n[o];
					if (s != null) switch (o) {
						case "src":
							r = !0;
							break;
						case "srcSet":
							a = !0;
							break;
						case "children":
						case "dangerouslySetInnerHTML": throw Error(i(137, t));
						default: $(e, t, o, s, n, null);
					}
				}
				a && $(e, t, "srcSet", n.srcSet, n, null), r && $(e, t, "src", n.src, n, null);
				return;
			case "input":
				Q("invalid", e);
				var c = o = s = a = null, l = null, u = null;
				for (r in n) if (n.hasOwnProperty(r)) {
					var d = n[r];
					if (d != null) switch (r) {
						case "name":
							a = d;
							break;
						case "type":
							s = d;
							break;
						case "checked":
							l = d;
							break;
						case "defaultChecked":
							u = d;
							break;
						case "value":
							o = d;
							break;
						case "defaultValue":
							c = d;
							break;
						case "children":
						case "dangerouslySetInnerHTML":
							if (d != null) throw Error(i(137, t));
							break;
						default: $(e, t, r, d, n, null);
					}
				}
				sn(e, o, c, l, u, s, a, !1);
				return;
			case "select":
				for (a in Q("invalid", e), r = s = o = null, n) if (n.hasOwnProperty(a) && (c = n[a], c != null)) switch (a) {
					case "value":
						o = c;
						break;
					case "defaultValue":
						s = c;
						break;
					case "multiple": r = c;
					default: $(e, t, a, c, n, null);
				}
				t = o, n = s, e.multiple = !!r, t == null ? n != null && ln(e, !!r, n, !0) : ln(e, !!r, t, !1);
				return;
			case "textarea":
				for (s in Q("invalid", e), o = a = r = null, n) if (n.hasOwnProperty(s) && (c = n[s], c != null)) switch (s) {
					case "value":
						r = c;
						break;
					case "defaultValue":
						a = c;
						break;
					case "children":
						o = c;
						break;
					case "dangerouslySetInnerHTML":
						if (c != null) throw Error(i(91));
						break;
					default: $(e, t, s, c, n, null);
				}
				R(e, r, a, o);
				return;
			case "option":
				for (l in n) n.hasOwnProperty(l) && (r = n[l], r != null) && (l === "selected" ? e.selected = r && typeof r != "function" && typeof r != "symbol" : $(e, t, l, r, n, null));
				return;
			case "dialog":
				Q("beforetoggle", e), Q("toggle", e), Q("cancel", e), Q("close", e);
				break;
			case "iframe":
			case "object":
				Q("load", e);
				break;
			case "video":
			case "audio":
				for (r = 0; r < zf.length; r++) Q(zf[r], e);
				break;
			case "image":
				Q("error", e), Q("load", e);
				break;
			case "details":
				Q("toggle", e);
				break;
			case "embed":
			case "source":
			case "link": Q("error", e), Q("load", e);
			case "area":
			case "base":
			case "br":
			case "col":
			case "hr":
			case "keygen":
			case "meta":
			case "param":
			case "track":
			case "wbr":
			case "menuitem":
				for (u in n) if (n.hasOwnProperty(u) && (r = n[u], r != null)) switch (u) {
					case "children":
					case "dangerouslySetInnerHTML": throw Error(i(137, t));
					default: $(e, t, u, r, n, null);
				}
				return;
			default: if (hn(t)) {
				for (d in n) n.hasOwnProperty(d) && (r = n[d], r !== void 0 && tp(e, t, d, r, n, void 0));
				return;
			}
		}
		for (c in n) n.hasOwnProperty(c) && (r = n[c], r != null && $(e, t, c, r, n, null));
	}
	var rp = {};
	function ip(e, t, n, r) {
		switch (t) {
			case "div":
			case "span":
			case "svg":
			case "path":
			case "a":
			case "g":
			case "p":
			case "li": break;
			case "input":
				var a = null, o = null, s = null, c = null, l = null, u = null, d = null;
				for (m in n) {
					var f = n[m];
					if (n.hasOwnProperty(m) && f != null) switch (m) {
						case "checked":
						case "value": break;
						case "defaultValue": l = f;
						default: r.hasOwnProperty(m) || $(e, t, m, null, r, f);
					}
				}
				for (var p in r) {
					var m = r[p];
					if (f = n[p], r.hasOwnProperty(p) && (m != null || f != null)) switch (p) {
						case "type":
							m !== f && (L = !0), o = m;
							break;
						case "name":
							m !== f && (L = !0), a = m;
							break;
						case "checked":
							m !== f && (L = !0), u = m;
							break;
						case "defaultChecked":
							m !== f && (L = !0), d = m;
							break;
						case "value":
							m !== f && (L = !0), s = m;
							break;
						case "defaultValue":
							m !== f && (L = !0), c = m;
							break;
						case "children":
						case "dangerouslySetInnerHTML":
							if (m != null) throw Error(i(137, t));
							break;
						default: m !== f && $(e, t, p, m, r, f);
					}
				}
				on(e, s, c, l, u, d, o, a);
				return;
			case "select":
				for (o in m = s = c = p = null, n) if (l = n[o], n.hasOwnProperty(o) && l != null) switch (o) {
					case "value": break;
					case "multiple": m = l;
					default: r.hasOwnProperty(o) || $(e, t, o, null, r, l);
				}
				for (a in r) if (o = r[a], l = n[a], r.hasOwnProperty(a) && (o != null || l != null)) switch (a) {
					case "value":
						o !== l && (L = !0), p = o;
						break;
					case "defaultValue":
						o !== l && (L = !0), c = o;
						break;
					case "multiple": o !== l && (L = !0), s = o;
					default: o !== l && $(e, t, a, o, r, l);
				}
				t = c, n = s, r = m, p == null ? !!r != !!n && (t == null ? ln(e, !!n, n ? [] : "", !1) : ln(e, !!n, t, !0)) : ln(e, !!n, p, !1);
				return;
			case "textarea":
				for (c in m = p = null, n) if (a = n[c], n.hasOwnProperty(c) && a != null && !r.hasOwnProperty(c)) switch (c) {
					case "value":
					case "children": break;
					default: $(e, t, c, null, r, a);
				}
				for (s in r) if (a = r[s], o = n[s], r.hasOwnProperty(s) && (a != null || o != null)) switch (s) {
					case "value":
						a !== o && (L = !0), p = a;
						break;
					case "defaultValue":
						a !== o && (L = !0), m = a;
						break;
					case "children": break;
					case "dangerouslySetInnerHTML":
						if (a != null) throw Error(i(91));
						break;
					default: a !== o && $(e, t, s, a, r, o);
				}
				un(e, p, m);
				return;
			case "option":
				for (var h in n) p = n[h], n.hasOwnProperty(h) && p != null && !r.hasOwnProperty(h) && (h === "selected" ? e.selected = !1 : $(e, t, h, null, r, p));
				for (l in r) p = r[l], m = n[l], r.hasOwnProperty(l) && p !== m && (p != null || m != null) && (l === "selected" ? (p !== m && (L = !0), e.selected = p && typeof p != "function" && typeof p != "symbol") : $(e, t, l, p, r, m));
				return;
			case "img":
			case "link":
			case "area":
			case "base":
			case "br":
			case "col":
			case "embed":
			case "hr":
			case "keygen":
			case "meta":
			case "param":
			case "source":
			case "track":
			case "wbr":
			case "menuitem":
				for (var g in n) p = n[g], n.hasOwnProperty(g) && p != null && !r.hasOwnProperty(g) && $(e, t, g, null, r, p);
				for (u in r) if (p = r[u], m = n[u], r.hasOwnProperty(u) && p !== m && (p != null || m != null)) switch (u) {
					case "children":
					case "dangerouslySetInnerHTML":
						if (p != null) throw Error(i(137, t));
						break;
					default: $(e, t, u, p, r, m);
				}
				return;
			default: if (hn(t)) {
				for (var _ in n) p = n[_], n.hasOwnProperty(_) && p !== void 0 && !r.hasOwnProperty(_) && tp(e, t, _, void 0, r, p);
				for (d in r) p = r[d], m = n[d], !r.hasOwnProperty(d) || p === m || p === void 0 && m === void 0 || tp(e, t, d, p, r, m);
				return;
			}
		}
		for (var v in n) p = n[v], n.hasOwnProperty(v) && p != null && !r.hasOwnProperty(v) && $(e, t, v, null, r, p);
		for (f in r) p = r[f], m = n[f], !r.hasOwnProperty(f) || p === m || p == null && m == null || $(e, t, f, p, r, m);
	}
	function ap(e) {
		switch (e) {
			case "css":
			case "script":
			case "font":
			case "img":
			case "image":
			case "input":
			case "link": return !0;
			default: return !1;
		}
	}
	function op() {
		if (typeof performance.getEntriesByType == "function") {
			for (var e = 0, t = 0, n = performance.getEntriesByType("resource"), r = 0; r < n.length; r++) {
				var i = n[r], a = i.transferSize, o = i.initiatorType, s = i.duration;
				if (a && s && ap(o)) {
					for (o = 0, s = i.responseEnd, r += 1; r < n.length; r++) {
						var c = n[r], l = c.startTime;
						if (l > s) break;
						var u = c.transferSize, d = c.initiatorType;
						u && ap(d) && (c = c.responseEnd, o += u * (c < s ? 1 : (s - l) / (c - l)));
					}
					if (--r, t += 8 * (a + o) / (i.duration / 1e3), e++, 10 < e) break;
				}
			}
			if (0 < e) return t / e / 1e6;
		}
		return navigator.connection && (e = navigator.connection.downlink, typeof e == "number") ? e : 5;
	}
	var sp = null, cp = null;
	function lp(e) {
		return e.nodeType === 9 ? e : e.ownerDocument;
	}
	function up(e) {
		switch (e) {
			case "http://www.w3.org/2000/svg": return 1;
			case "http://www.w3.org/1998/Math/MathML": return 2;
			default: return 0;
		}
	}
	function dp(e, t) {
		if (e === 0) switch (t) {
			case "svg": return 1;
			case "math": return 2;
			default: return 0;
		}
		return e === 1 && t === "foreignObject" ? 0 : e;
	}
	function fp(e, t, n, r) {
		return n = lp(n).createElement(e), n[wt] = r, n[Tt] = t, np(n, e, t), Rt(n), n;
	}
	function pp(e, t) {
		return e === "textarea" || e === "noscript" || typeof t.children == "string" || typeof t.children == "number" || typeof t.children == "bigint" || typeof t.dangerouslySetInnerHTML == "object" && t.dangerouslySetInnerHTML !== null && t.dangerouslySetInnerHTML.__html != null;
	}
	var mp = null;
	function hp() {
		var e = window.event;
		return e && e.type === "popstate" ? e !== mp && (mp = e, !0) : (mp = null, !1);
	}
	var gp = typeof setTimeout == "function" ? setTimeout : void 0, _p = typeof clearTimeout == "function" ? clearTimeout : void 0, vp = typeof Promise == "function" ? Promise : void 0, yp = typeof requestAnimationFrame == "function" ? requestAnimationFrame : gp, bp = typeof queueMicrotask == "function" ? queueMicrotask : vp === void 0 ? gp : function(e) {
		return vp.resolve(null).then(e).catch(xp);
	};
	function xp(e) {
		setTimeout(function() {
			throw e;
		});
	}
	function Sp(e) {
		return e === "head";
	}
	function Cp(e, t) {
		var n = t, r = 0;
		do {
			var i = n.nextSibling;
			if (e.removeChild(n), i && i.nodeType === 8) {
				if (n = i.data, n === "/$" || n === "/&") {
					if (r === 0) {
						e.removeChild(i), Hh(t);
						return;
					}
					r--;
				} else if (n === "$" || n === "$?" || n === "$~" || n === "$!" || n === "&") r++;
				else if (n === "html") _m(e.ownerDocument.documentElement);
				else if (n === "head") {
					n = e.ownerDocument.head, _m(n);
					for (var a = n.firstChild; a;) {
						var o = a.nextSibling, s = a.nodeName;
						a[jt] || s === "SCRIPT" || s === "STYLE" || s === "LINK" && a.rel.toLowerCase() === "stylesheet" || n.removeChild(a), a = o;
					}
				} else n === "body" && _m(e.ownerDocument.body);
			}
			n = i;
		} while (n);
		Hh(t);
	}
	function wp(e, t) {
		var n = e;
		e = 0;
		do {
			var r = n.nextSibling;
			if (n.nodeType === 1 ? t ? (n._stashedDisplay = n.style.display, n.style.display = "none") : (n.style.display = n._stashedDisplay || "", n.getAttribute("style") === "" && n.removeAttribute("style")) : n.nodeType === 3 && (t ? (n._stashedText = n.nodeValue, n.nodeValue = "") : n.nodeValue = n._stashedText || ""), r && r.nodeType === 8) {
				if (n = r.data, n === "/$") {
					if (e === 0) break;
					e--;
				} else n !== "$" && n !== "$?" && n !== "$~" && n !== "$!" || e++;
			}
			n = r;
		} while (n);
	}
	function Tp(e, t, n) {
		if (t = CSS.escape(t) === t ? t : "r-" + btoa(t).replace(/=/g, ""), e.style.viewTransitionName = t, n != null && (e.style.viewTransitionClass = n), n = getComputedStyle(e), n.display === "inline") {
			if (t = e.getClientRects(), t.length === 1) var r = 1;
			else for (var i = r = 0; i < t.length; i++) {
				var a = t[i];
				0 < a.width && 0 < a.height && r++;
			}
			r === 1 && (e = e.style, e.display = t.length === 1 ? "inline-block" : "block", e.marginTop = "-" + n.paddingTop, e.marginBottom = "-" + n.paddingBottom);
		}
	}
	function Ep(e, t) {
		e = e.style, t = t.style;
		var n = t == null ? null : t.hasOwnProperty("viewTransitionName") ? t.viewTransitionName : t.hasOwnProperty("view-transition-name") ? t["view-transition-name"] : null;
		e.viewTransitionName = n == null || typeof n == "boolean" ? "" : ("" + n).trim(), n = t == null ? null : t.hasOwnProperty("viewTransitionClass") ? t.viewTransitionClass : t.hasOwnProperty("view-transition-class") ? t["view-transition-class"] : null, e.viewTransitionClass = n == null || typeof n == "boolean" ? "" : ("" + n).trim(), e.display === "inline-block" && (t == null ? e.display = e.margin = "" : (n = t.display, e.display = n == null || typeof n == "boolean" ? "" : n, n = t.margin, n == null ? (n = t.hasOwnProperty("marginTop") ? t.marginTop : t["margin-top"], e.marginTop = n == null || typeof n == "boolean" ? "" : n, t = t.hasOwnProperty("marginBottom") ? t.marginBottom : t["margin-bottom"], e.marginBottom = t == null || typeof t == "boolean" ? "" : t) : e.margin = n));
	}
	function Dp(e, t, n) {
		return n = n.ownerDocument.defaultView, {
			rect: e,
			abs: t.position === "absolute" || t.position === "fixed",
			clip: t.clipPath !== "none" || t.overflow !== "visible" || t.filter !== "none" || t.mask !== "none" || t.mask !== "none" || t.borderRadius !== "0px",
			view: 0 <= e.bottom && 0 <= e.right && e.top <= n.innerHeight && e.left <= n.innerWidth
		};
	}
	function Op(e) {
		return Dp(e.getBoundingClientRect(), getComputedStyle(e), e);
	}
	function kp(e) {
		var t = e.getBoundingClientRect();
		t = new DOMRect(t.x + 2e4, t.y + 2e4, t.width, t.height);
		var n = getComputedStyle(e);
		return Dp(t, n, e);
	}
	function Ap(e) {
		return e.documentElement.clientHeight;
	}
	function jp(e) {
		this.addEventListener("load", e), this.addEventListener("error", e);
	}
	function Mp(e, t, n, r, i, a, o, s, c) {
		var l = t.nodeType === 9 ? t : t.ownerDocument;
		try {
			var u = l.startViewTransition({
				update: function() {
					var t = l.defaultView, n = t.navigation && t.navigation.transition, o = l.fonts.status;
					r();
					var s = [];
					if (o === "loaded" && (Ap(l), l.fonts.status === "loading" && s.push(l.fonts.ready)), o = s.length, e !== null) for (var c = e.suspenseyImages, u = 0, d = 0; d < c.length; d++) {
						var f = c[d];
						if (!f.complete) {
							var p = f.getBoundingClientRect();
							if (0 < p.bottom && 0 < p.right && p.top < t.innerHeight && p.left < t.innerWidth) {
								if (u += Xm(f), u > $m) {
									s.length = o;
									break;
								}
								f = new Promise(jp.bind(f)), s.push(f);
							}
						}
					}
					if (0 < s.length) return t = Promise.race([Promise.all(s), new Promise(function(e) {
						return setTimeout(e, 500);
					})]).then(i, i), (n ? Promise.allSettled([n.finished, t]) : t).then(a, a);
					if (i(), n) return n.finished.then(a, a);
					a();
				},
				types: n
			});
			l.__reactViewTransition = u;
			var d = [];
			return u.ready.then(function() {
				for (var e = l.documentElement.getAnimations({ subtree: !0 }), t = 0; t < e.length; t++) {
					var n = e[t], r = n.effect, i = r.pseudoElement;
					if (i != null && i.startsWith("::view-transition")) {
						d.push(n), n = r.getKeyframes();
						for (var a = i = void 0, s = !0, c = 0; c < n.length; c++) {
							var u = n[c], f = u.width;
							if (i === void 0) i = f;
							else if (i !== f) {
								s = !1;
								break;
							}
							if (f = u.height, a === void 0) a = f;
							else if (a !== f) {
								s = !1;
								break;
							}
							delete u.width, delete u.height, u.transform === "none" && delete u.transform;
						}
						s && i !== void 0 && a !== void 0 && (r.setKeyframes(n), s = getComputedStyle(r.target, r.pseudoElement), s.width !== i || s.height !== a) && (s = n[0], s.width = i, s.height = a, s = n[n.length - 1], s.width = i, s.height = a, r.setKeyframes(n));
					}
				}
				o();
			}, function(e) {
				l.__reactViewTransition === u && (l.__reactViewTransition = null);
				try {
					if (typeof e == "object" && e) switch (e.name) {
						case "InvalidStateError": (e.message === "View transition was skipped because document visibility state is hidden." || e.message === "Skipping view transition because document visibility state has become hidden." || e.message === "Skipping view transition because viewport size changed." || e.message === "Transition was aborted because of invalid state") && (e = null);
					}
					e !== null && c(e);
				} finally {
					r(), i(), o();
				}
			}), u.finished.finally(function() {
				for (var e = 0; e < d.length; e++) d[e].cancel();
				l.__reactViewTransition === u && (l.__reactViewTransition = null), s();
			}), u;
		} catch {
			return r(), i(), o(), null;
		}
	}
	function Np(e, t) {
		this._scope = document.documentElement, this._selector = "::view-transition-" + e + "(" + t + ")";
	}
	Np.prototype.animate = function(e, t) {
		return t = typeof t == "number" ? { duration: t } : T({}, t), t.pseudoElement = this._selector, this._scope.animate(e, t);
	}, Np.prototype.getAnimations = function() {
		for (var e = this._scope, t = this._selector, n = e.getAnimations({ subtree: !0 }), r = [], i = 0; i < n.length; i++) {
			var a = n[i].effect;
			a !== null && a.target === e && a.pseudoElement === t && r.push(n[i]);
		}
		return r;
	}, Np.prototype.getComputedStyle = function() {
		return getComputedStyle(this._scope, this._selector);
	};
	function Pp(e) {
		return {
			name: e,
			group: new Np("group", e),
			imagePair: new Np("image-pair", e),
			old: new Np("old", e),
			new: new Np("new", e)
		};
	}
	function Fp(e) {
		this._fragmentFiber = e, this._observers = this._eventListeners = null;
	}
	Fp.prototype.addEventListener = function(e, t, n) {
		var r = null, i = null;
		if (!(n != null && typeof n != "boolean" && (r = n.signal || null, r !== null && r.aborted))) {
			this._eventListeners === null && (this._eventListeners = []);
			var a = this._eventListeners;
			if (Bp(a, e, t, n) === -1) {
				var o = this, s = t;
				n != null && typeof n != "boolean" && !0 === n.once && (s = function(r) {
					o.removeEventListener(e, t, n), typeof t == "function" ? t.call(this, r) : t.handleEvent(r);
				}), r !== null && (i = o.removeEventListener.bind(o, e, t, n), r.addEventListener("abort", i, { once: !0 }), i = r.removeEventListener.bind(r, "abort", i)), r = Rp(n), a.push({
					type: e,
					listener: t,
					optionsOrUseCapture: n,
					attachedListener: s,
					cleanup: i
				}), h(this._fragmentFiber.child, !1, Ip, e, s, r);
			}
			this._eventListeners = a;
		}
	};
	function Ip(e, t, n, r) {
		return b(e).addEventListener(t, n, r), !1;
	}
	Fp.prototype.removeEventListener = function(e, t, n) {
		var r = this._eventListeners;
		if (r !== null && (t = Bp(r, e, t, n), t !== -1)) {
			var i = r[t];
			n = i.attachedListener;
			var a = i.cleanup;
			i = Rp(i.optionsOrUseCapture), h(this._fragmentFiber.child, !1, Lp, e, n, i), r.splice(t, 1), a !== null && a();
		}
	};
	function Lp(e, t, n, r) {
		return b(e).removeEventListener(t, n, r), !1;
	}
	function Rp(e) {
		return e != null && typeof e != "boolean" && (!0 === e.once || e.signal instanceof AbortSignal) ? {
			capture: e.capture,
			passive: e.passive
		} : e;
	}
	function zp(e) {
		return e == null ? "c=0" : typeof e == "boolean" ? "c=" + (e ? "1" : "0") : "c=" + (e.capture ? "1" : "0");
	}
	function Bp(e, t, n, r) {
		if (e.length === 0) return -1;
		r = zp(r);
		for (var i = 0; i < e.length; i++) {
			var a = e[i];
			if (a.type === t && a.listener === n && zp(a.optionsOrUseCapture) === r) return i;
		}
		return -1;
	}
	Fp.prototype.dispatchEvent = function(e) {
		var t = g(this._fragmentFiber);
		if (t === null) return !0;
		t = b(t);
		var n = this._eventListeners;
		if (n !== null && 0 < n.length || !e.bubbles) {
			var r = t.nodeType === 9 ? t.createComment("") : document.createTextNode("");
			if (n) for (var i = 0; i < n.length; i++) {
				var a = n[i];
				r.addEventListener(a.type, a.attachedListener, Rp(a.optionsOrUseCapture));
			}
			if (t.appendChild(r), e = r.dispatchEvent(e), n) for (i = 0; i < n.length; i++) a = n[i], r.removeEventListener(a.type, a.attachedListener, Rp(a.optionsOrUseCapture));
			return t.removeChild(r), e;
		}
		return t.dispatchEvent(e);
	}, Fp.prototype.focus = function(e) {
		h(this._fragmentFiber.child, !0, Vp, e, void 0, void 0);
	};
	function Vp(e, t) {
		return e.tag !== 6 && (e = b(e), pm(e, t));
	}
	Fp.prototype.focusLast = function(e) {
		var t = [];
		h(this._fragmentFiber.child, !0, Hp, t, void 0, void 0);
		for (var n = t.length - 1; 0 <= n && !Vp(t[n], e); n--);
	};
	function Hp(e, t) {
		return t.push(e), !1;
	}
	Fp.prototype.blur = function() {
		var e = g(this._fragmentFiber);
		e !== null && (e = b(e), e = lp(e).activeElement, e !== null && h(this._fragmentFiber.child, !1, Up, e, void 0, void 0));
	};
	function Up(e, t) {
		return e.tag !== 6 && (e = b(e), e === t || e.contains(t) ? (t.blur(), !0) : !1);
	}
	Fp.prototype.observeUsing = function(e) {
		this._observers === null && (this._observers = /* @__PURE__ */ new Set()), this._observers.add(e), h(this._fragmentFiber.child, !1, Wp, e, void 0, void 0);
	};
	function Wp(e, t) {
		return e.tag === 6 || (e = b(e), t.observe(e)), !1;
	}
	Fp.prototype.unobserveUsing = function(e) {
		var t = this._observers;
		if (t !== null && t.has(e)) {
			t.delete(e), h(this._fragmentFiber.child, !1, Gp, e, void 0, void 0);
			for (var n = t = 0; n < Kp.length; n++) {
				var r = Kp[n];
				r.fragmentInstance === this && r.observer === e ? e.unobserve(r.instance) : Kp[t++] = r;
			}
			Kp.length = t;
		}
	};
	function Gp(e, t) {
		return e.tag === 6 || (e = b(e), t.unobserve(e)), !1;
	}
	var Kp = [], qp = !1;
	function Jp(e, t, n) {
		Kp.push({
			fragmentInstance: e,
			observer: t,
			instance: n
		}), qp || (qp = !0, mm(function() {
			qp = !1;
			var e = Kp;
			Kp = [];
			for (var t = 0; t < e.length; t++) {
				var n = e[t];
				n.observer.unobserve(n.instance);
			}
		}));
	}
	Fp.prototype.getClientRects = function() {
		var e = [];
		return h(this._fragmentFiber.child, !1, Yp, e, void 0, void 0), e;
	};
	function Yp(e, t) {
		if (e.tag === 6) {
			e = e.stateNode;
			var n = e.ownerDocument.createRange();
			n.selectNodeContents(e), t.push.apply(t, n.getClientRects());
		} else e = b(e), t.push.apply(t, e.getClientRects());
		return !1;
	}
	Fp.prototype.getRootNode = function(e) {
		var t = g(this._fragmentFiber);
		return t === null ? this : b(t).getRootNode(e);
	}, Fp.prototype.compareDocumentPosition = function(e) {
		var t = g(this._fragmentFiber);
		if (t === null) return Node.DOCUMENT_POSITION_DISCONNECTED;
		var n = [];
		h(this._fragmentFiber.child, !1, Hp, n, void 0, void 0);
		var r = b(t);
		if (n.length === 0) {
			if (n = r, _(this._fragmentFiber)) {
				e: {
					for (t = this._fragmentFiber.return; t !== null;) {
						if (t.tag === 4) {
							t = t.stateNode.containerInfo;
							break e;
						}
						if (t.tag === 3 || t.tag === 5 || t.tag === 27) break;
						t = t.return;
					}
					t = null;
				}
				t != null && (n = t);
			}
			t = this._fragmentFiber;
			var i = r = n.compareDocumentPosition(e);
			return n === e ? i = Node.DOCUMENT_POSITION_CONTAINS : r & Node.DOCUMENT_POSITION_CONTAINED_BY && (n = v(t)[1], n === null ? i = Node.DOCUMENT_POSITION_PRECEDING : (e = b(n).compareDocumentPosition(e), i = e === 0 || e & Node.DOCUMENT_POSITION_FOLLOWING ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING)), i |= Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC;
		}
		t = b(n[0]), i = b(n[n.length - 1]);
		var a = _(this._fragmentFiber) ? t.parentElement : r;
		if (a == null) return Node.DOCUMENT_POSITION_DISCONNECTED;
		r = a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_CONTAINED_BY, a = a.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_CONTAINED_BY;
		var o = t.compareDocumentPosition(e), s = i.compareDocumentPosition(e), c = o & Node.DOCUMENT_POSITION_CONTAINED_BY || s & Node.DOCUMENT_POSITION_CONTAINED_BY;
		return s = r && a && o & Node.DOCUMENT_POSITION_FOLLOWING && s & Node.DOCUMENT_POSITION_PRECEDING, t = r && t === e || a && i === e || c || s ? Node.DOCUMENT_POSITION_CONTAINED_BY : !r && t === e || !a && i === e ? Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC : o, t & Node.DOCUMENT_POSITION_DISCONNECTED || t & Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC || Xp(t, this._fragmentFiber, n[0], n[n.length - 1], e) ? t : Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC;
	};
	function Xp(e, t, n, r, i) {
		var a = Pt(i);
		if (e & Node.DOCUMENT_POSITION_CONTAINED_BY) {
			if (n = !!a) e: {
				for (; a !== null;) {
					if (a.tag === 7 && (a === t || a.alternate === t)) {
						n = !0;
						break e;
					}
					a = a.return;
				}
				n = !1;
			}
			return n;
		}
		if (e & Node.DOCUMENT_POSITION_CONTAINS) {
			if (a === null) return a = i.ownerDocument, i === a || i === a.documentElement || i === a.body;
			e: {
				for (a = t, t = g(t); a !== null;) {
					if (!(a.tag !== 5 && a.tag !== 3 && a.tag !== 27 || a !== t && a.alternate !== t)) {
						a = !0;
						break e;
					}
					a = a.return;
				}
				a = !1;
			}
			return a;
		}
		return e & Node.DOCUMENT_POSITION_PRECEDING ? ((t = !!a) && !(t = a === n) && (t = te(n, a, w), t === null ? t = !1 : (h(t, !0, ee, a, n), a = x, x = null, t = a !== null)), t) : e & Node.DOCUMENT_POSITION_FOLLOWING ? ((t = !!a) && !(t = a === r) && (t = te(r, a, w), t === null ? t = !1 : (h(t, !0, C, a, r), a = x, S = x = null, t = a !== null)), t) : !1;
	}
	function Zp(e, t) {
		var n = e.ownerDocument.createRange();
		n.selectNodeContents(e), e = n.getBoundingClientRect(), window.scrollTo(window.scrollX + e.left, t ? window.scrollY + e.top : window.scrollY + e.bottom - window.innerHeight);
	}
	Fp.prototype.scrollIntoView = function(e) {
		if (typeof e == "object") throw Error(i(566));
		var t = [];
		h(this._fragmentFiber.child, !1, Hp, t, void 0, void 0);
		var n = !1 !== e;
		if (t.length === 0) {
			var r = v(this._fragmentFiber);
			if (r = n ? r[1] || r[0] || g(this._fragmentFiber) : r[0] || r[1], r === null) return;
			if (r.tag === 6) {
				e = b(r), Zp(e, n);
				return;
			}
			if (r = b(r), r.nodeType !== 9) {
				if (r.nodeType === 11) {
					n = "host" in r ? r.host : null, n !== null && n.scrollIntoView(e);
					return;
				}
				r.scrollIntoView(e);
			}
		}
		for (r = n ? t.length - 1 : 0; r !== (n ? -1 : t.length);) {
			var a = t[r];
			a.tag === 6 ? (a = b(a), Zp(a, n)) : b(a).scrollIntoView(e), r += n ? -1 : 1;
		}
	};
	function Qp(e, t) {
		return e = b(e), $p(e, t), !1;
	}
	function $p(e, t) {
		e.reactFragments ??= /* @__PURE__ */ new Set(), e.reactFragments.add(t);
	}
	function em(e, t) {
		var n = t._eventListeners;
		if (n !== null) for (var r = 0; r < n.length; r++) {
			var i = n[r];
			e.addEventListener(i.type, i.attachedListener, Rp(i.optionsOrUseCapture));
		}
		e.nodeType !== 3 && (n = t._observers, n !== null && n.forEach(function(n) {
			for (var r = 0, i = 0; i < Kp.length; i++) {
				var a = Kp[i];
				(a.fragmentInstance !== t || a.observer !== n || a.instance !== e) && (Kp[r++] = a);
			}
			Kp.length = r, n.observe(e);
		}), $p(e, t));
	}
	function tm(e, t) {
		var n = t._eventListeners;
		if (n !== null) for (var r = 0; r < n.length; r++) {
			var i = n[r];
			e.removeEventListener(i.type, i.attachedListener, Rp(i.optionsOrUseCapture));
		}
		e.nodeType !== 3 && (n = t._observers, n !== null && n.forEach(function(n) {
			typeof n.rootMargin == "string" ? Jp(t, n, e) : n.unobserve(e);
		}), e.reactFragments != null && e.reactFragments.delete(t));
	}
	function nm(e) {
		var t = e.firstChild;
		for (t && t.nodeType === 10 && (t = t.nextSibling); t;) {
			var n = t;
			switch (t = t.nextSibling, n.nodeName) {
				case "HTML":
				case "HEAD":
				case "BODY":
					nm(n), Nt(n);
					continue;
				case "SCRIPT":
				case "STYLE": continue;
				case "LINK": if (n.rel.toLowerCase() === "stylesheet") continue;
			}
			e.removeChild(n);
		}
	}
	function rm(e, t, n, r) {
		for (; e.nodeType === 1;) {
			var i = n;
			if (e.nodeName.toLowerCase() !== t.toLowerCase()) {
				if (!r && (e.nodeName !== "INPUT" || e.type !== "hidden")) break;
			} else if (!r) {
				if (t === "input" && e.type === "hidden") {
					var a = i.name == null ? null : "" + i.name;
					if (i.type === "hidden" && e.getAttribute("name") === a) return e;
				} else return e;
			} else if (!e[jt]) switch (t) {
				case "meta":
					if (!e.hasAttribute("itemprop")) break;
					return e;
				case "link":
					if (a = e.getAttribute("rel"), a === "stylesheet" && e.hasAttribute("data-precedence") || a !== i.rel || e.getAttribute("href") !== (i.href == null || i.href === "" ? null : i.href) || e.getAttribute("crossorigin") !== (i.crossOrigin == null ? null : i.crossOrigin) || e.getAttribute("title") !== (i.title == null ? null : i.title)) break;
					return e;
				case "style":
					if (e.hasAttribute("data-precedence")) break;
					return e;
				case "script":
					if (a = e.getAttribute("src"), (a !== (i.src == null ? null : i.src) || e.getAttribute("type") !== (i.type == null ? null : i.type) || e.getAttribute("crossorigin") !== (i.crossOrigin == null ? null : i.crossOrigin)) && a && e.hasAttribute("async") && !e.hasAttribute("itemprop")) break;
					return e;
				default: return e;
			}
			if (e = lm(e.nextSibling), e === null) break;
		}
		return null;
	}
	function im(e, t, n) {
		if (t === "") return null;
		for (; e.nodeType !== 3;) if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !n || (e = lm(e.nextSibling), e === null)) return null;
		return e;
	}
	function am(e, t) {
		for (; e.nodeType !== 8;) if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !t || (e = lm(e.nextSibling), e === null)) return null;
		return e;
	}
	function om(e) {
		return e.data === "$?" || e.data === "$~";
	}
	function sm(e) {
		return e.data === "$!" || e.data === "$?" && e.ownerDocument.readyState !== "loading";
	}
	function cm(e, t) {
		var n = e.ownerDocument;
		if (e.data === "$~") e._reactRetry = t;
		else if (e.data !== "$?" || n.readyState !== "loading") t();
		else {
			var r = function() {
				t(), n.removeEventListener("DOMContentLoaded", r);
			};
			n.addEventListener("DOMContentLoaded", r), e._reactRetry = r;
		}
	}
	function lm(e) {
		for (; e != null; e = e.nextSibling) {
			var t = e.nodeType;
			if (t === 1 || t === 3) break;
			if (t === 8) {
				if (t = e.data, t === "$" || t === "$!" || t === "$?" || t === "$~" || t === "&" || t === "F!" || t === "F") break;
				if (t === "/$" || t === "/&") return null;
			}
		}
		return e;
	}
	var um = null;
	function dm(e) {
		e = e.nextSibling;
		for (var t = 0; e;) {
			if (e.nodeType === 8) {
				var n = e.data;
				if (n === "/$" || n === "/&") {
					if (t === 0) return lm(e.nextSibling);
					t--;
				} else n !== "$" && n !== "$!" && n !== "$?" && n !== "$~" && n !== "&" || t++;
			}
			e = e.nextSibling;
		}
		return null;
	}
	function fm(e) {
		e = e.previousSibling;
		for (var t = 0; e;) {
			if (e.nodeType === 8) {
				var n = e.data;
				if (n === "$" || n === "$!" || n === "$?" || n === "$~" || n === "&") {
					if (t === 0) return e;
					t--;
				} else n !== "/$" && n !== "/&" || t++;
			}
			e = e.previousSibling;
		}
		return null;
	}
	function pm(e, t) {
		function n() {
			r = !0;
		}
		if (e.ownerDocument.activeElement === e) return !0;
		var r = !1;
		try {
			e.ownerDocument.addEventListener("focus", n, !0), (e.focus || HTMLElement.prototype.focus).call(e, t);
		} finally {
			e.ownerDocument.removeEventListener("focus", n, !0);
		}
		return r;
	}
	function mm(e) {
		yp(function() {
			yp(function(t) {
				return e(t);
			});
		});
	}
	function hm(e, t, n) {
		switch (t = lp(n), e) {
			case "html":
				if (e = t.documentElement, !e) throw Error(i(452));
				return e;
			case "head":
				if (e = t.head, !e) throw Error(i(453));
				return e;
			case "body":
				if (e = t.body, !e) throw Error(i(454));
				return e;
			default: throw Error(i(451));
		}
	}
	function gm(e, t, n) {
		for (var r in n) {
			var i = n[r];
			n.hasOwnProperty(r) && i != null && $(e, t, r, null, rp, i);
		}
		n.dangerouslySetInnerHTML != null && (e.textContent = ""), e.onclick === yn && (e.onclick = null), Nt(e);
	}
	function _m(e) {
		for (var t = e.attributes; t.length;) e.removeAttributeNode(t[0]);
		Nt(e);
	}
	var vm = /* @__PURE__ */ new Map(), ym = /* @__PURE__ */ new Set();
	function bm(e) {
		if (typeof e.getRootNode == "function") {
			var t = e.getRootNode();
			if (t.nodeType === 9 || t.nodeType === 11) return t;
		}
		return e.nodeType === 9 ? e : e.ownerDocument;
	}
	var xm = F.d;
	F.d = {
		f: Sm,
		r: Cm,
		D: Em,
		C: Dm,
		L: Om,
		m: km,
		X: jm,
		S: Am,
		M: Mm
	};
	function Sm() {
		var e = xm.f(), t = zd();
		return e || t;
	}
	function Cm(e) {
		var t = Ft(e);
		t !== null && t.tag === 5 && t.type === "form" ? nc(t) : xm.r(e);
	}
	var wm = typeof document > "u" ? null : document;
	function Tm(e, t, n) {
		var r = wm;
		if (r && typeof t == "string" && t) {
			var i = an(t);
			i = "link[rel=\"" + e + "\"][href=\"" + i + "\"]", typeof n == "string" && (i += "[crossorigin=\"" + n + "\"]"), ym.has(i) || (ym.add(i), e = {
				rel: e,
				crossOrigin: n,
				href: t
			}, r.querySelector(i) === null && (t = r.createElement("link"), np(t, "link", e), Rt(t), r.head.appendChild(t)));
		}
	}
	function Em(e) {
		xm.D(e), Tm("dns-prefetch", e, null);
	}
	function Dm(e, t) {
		xm.C(e, t), Tm("preconnect", e, t);
	}
	function Om(e, t, n) {
		xm.L(e, t, n);
		var r = wm;
		if (r && e && t) {
			var i = "link[rel=\"preload\"][as=\"" + an(t) + "\"]";
			t === "image" && n && n.imageSrcSet ? (i += "[imagesrcset=\"" + an(n.imageSrcSet) + "\"]", typeof n.imageSizes == "string" && (i += "[imagesizes=\"" + an(n.imageSizes) + "\"]")) : i += "[href=\"" + an(e) + "\"]";
			var a = i;
			switch (t) {
				case "style":
					a = Pm(e);
					break;
				case "script": a = Rm(e);
			}
			if (!(vm.has(a) || (e = T({
				rel: "preload",
				href: t === "image" && n && n.imageSrcSet ? void 0 : e,
				as: t
			}, n), vm.set(a, e), r.querySelector(i) !== null || t === "style" && r.querySelector(Fm(a)) || t === "script" && r.querySelector(zm(a))))) {
				var o = r.createElement("link");
				np(o, "link", e), t === "style" && (o[Mt] = !0, o.onload = o.onerror = function() {
					zt(o);
				}), Rt(o), r.head.appendChild(o);
			}
		}
	}
	function km(e, t) {
		xm.m(e, t);
		var n = wm;
		if (n && e) {
			var r = t && typeof t.as == "string" ? t.as : "script", i = "link[rel=\"modulepreload\"][as=\"" + an(r) + "\"][href=\"" + an(e) + "\"]", a = i;
			switch (r) {
				case "audioworklet":
				case "paintworklet":
				case "serviceworker":
				case "sharedworker":
				case "worker":
				case "script": a = Rm(e);
			}
			if (!vm.has(a) && (e = T({
				rel: "modulepreload",
				href: e
			}, t), vm.set(a, e), n.querySelector(i) === null)) {
				switch (r) {
					case "audioworklet":
					case "paintworklet":
					case "serviceworker":
					case "sharedworker":
					case "worker":
					case "script": if (n.querySelector(zm(a))) return;
				}
				r = n.createElement("link"), np(r, "link", e), Rt(r), n.head.appendChild(r);
			}
		}
	}
	function Am(e, t, n) {
		xm.S(e, t, n);
		var r = wm;
		if (r && e) {
			var i = Lt(r).hoistableStyles, a = Pm(e);
			t ||= "default";
			var o = i.get(a);
			if (!o) {
				var s = {
					loading: 0,
					preload: null
				};
				if (o = r.querySelector(Fm(a))) s.loading = 5;
				else {
					e = T({
						rel: "stylesheet",
						href: e,
						"data-precedence": t
					}, n), (n = vm.get(a)) && Hm(e, n);
					var c = o = r.createElement("link");
					Rt(c), np(c, "link", e), c._p = new Promise(function(e, t) {
						c.onload = e, c.onerror = t;
					}), c.addEventListener("load", function() {
						s.loading |= 1;
					}), c.addEventListener("error", function() {
						s.loading |= 2;
					}), s.loading |= 4, Vm(o, t, r);
				}
				o = {
					type: "stylesheet",
					instance: o,
					count: 1,
					state: s
				}, i.set(a, o);
			}
		}
	}
	function jm(e, t) {
		xm.X(e, t);
		var n = wm;
		if (n && e) {
			var r = Lt(n).hoistableScripts, i = Rm(e), a = r.get(i);
			a || (a = n.querySelector(zm(i)), a || (e = T({
				src: e,
				async: !0
			}, t), (t = vm.get(i)) && Um(e, t), a = n.createElement("script"), Rt(a), np(a, "link", e), n.head.appendChild(a)), a = {
				type: "script",
				instance: a,
				count: 1,
				state: null
			}, r.set(i, a));
		}
	}
	function Mm(e, t) {
		xm.M(e, t);
		var n = wm;
		if (n && e) {
			var r = Lt(n).hoistableScripts, i = Rm(e), a = r.get(i);
			a || (a = n.querySelector(zm(i)), a || (e = T({
				src: e,
				async: !0,
				type: "module"
			}, t), (t = vm.get(i)) && Um(e, t), a = n.createElement("script"), Rt(a), np(a, "link", e), n.head.appendChild(a)), a = {
				type: "script",
				instance: a,
				count: 1,
				state: null
			}, r.set(i, a));
		}
	}
	function Nm(e, t, n, r) {
		var a = (a = we.current) ? bm(a) : null;
		if (!a) throw Error(i(446));
		switch (e) {
			case "meta":
			case "title": return null;
			case "style": return typeof n.precedence == "string" && typeof n.href == "string" ? (n = Pm(n.href), t = Lt(a).hoistableStyles, r = t.get(n), r || (r = {
				type: "style",
				instance: null,
				count: 0,
				state: null
			}, t.set(n, r)), r) : {
				type: "void",
				instance: null,
				count: 0,
				state: null
			};
			case "link":
				if (n.rel === "stylesheet" && typeof n.href == "string" && typeof n.precedence == "string") {
					e = Pm(n.href);
					var o = Lt(a).hoistableStyles, s = o.get(e);
					if (s || (a = a.ownerDocument || a, s = {
						type: "stylesheet",
						instance: null,
						count: 0,
						state: {
							loading: 0,
							preload: null
						}
					}, o.set(e, s), (o = a.querySelector(Fm(e))) ? o._p || (s.instance = o, s.state.loading = 5) : (o = vm.get(e), o || (o = {
						rel: "preload",
						as: "style",
						href: n.href,
						crossOrigin: n.crossOrigin,
						integrity: n.integrity,
						media: n.media,
						hrefLang: n.hrefLang,
						referrerPolicy: n.referrerPolicy
					}, vm.set(e, o)), Lm(a, e, o, s.state))), t && r === null) throw Error(i(528, ""));
					return s;
				}
				if (t && r !== null) throw Error(i(529, ""));
				return null;
			case "script": return t = n.async, n = n.src, typeof n == "string" && t && typeof t != "function" && typeof t != "symbol" ? (n = Rm(n), t = Lt(a).hoistableScripts, r = t.get(n), r || (r = {
				type: "script",
				instance: null,
				count: 0,
				state: null
			}, t.set(n, r)), r) : {
				type: "void",
				instance: null,
				count: 0,
				state: null
			};
			default: throw Error(i(444, e));
		}
	}
	function Pm(e) {
		return "href=\"" + an(e) + "\"";
	}
	function Fm(e) {
		return "link[rel=\"stylesheet\"][" + e + "]";
	}
	function Im(e) {
		return T({}, e, {
			"data-precedence": e.precedence,
			precedence: null
		});
	}
	function Lm(e, t, n, r) {
		if (t = e.querySelector("link[rel=\"preload\"][as=\"style\"][" + t + "]")) {
			if (!0 !== t[Mt]) {
				r.loading = 1;
				return;
			}
		} else t = e.createElement("link"), t[Mt] = !0, t.onload = t.onerror = zt.bind(null, t), np(t, "link", n), Rt(t), e.head.appendChild(t);
		r.preload = t, t.addEventListener("load", function() {
			return r.loading |= 1;
		}), t.addEventListener("error", function() {
			return r.loading |= 2;
		});
	}
	function Rm(e) {
		return "[src=\"" + an(e) + "\"]";
	}
	function zm(e) {
		return "script[async]" + e;
	}
	function Bm(e, t, n) {
		if (t.count++, t.instance === null) switch (t.type) {
			case "style":
				var r = e.querySelector("style[data-href~=\"" + an(n.href) + "\"]");
				if (r) return t.instance = r, Rt(r), r;
				var a = T({}, n, {
					"data-href": n.href,
					"data-precedence": n.precedence,
					href: null,
					precedence: null
				});
				return r = (e.ownerDocument || e).createElement("style"), Rt(r), np(r, "style", a), Vm(r, n.precedence, e), t.instance = r;
			case "stylesheet":
				a = Pm(n.href);
				var o = e.querySelector(Fm(a));
				if (o) return t.state.loading |= 4, t.instance = o, Rt(o), o;
				r = Im(n), (a = vm.get(a)) && Hm(r, a), o = (e.ownerDocument || e).createElement("link"), Rt(o);
				var s = o;
				return s._p = new Promise(function(e, t) {
					s.onload = e, s.onerror = t;
				}), np(o, "link", r), t.state.loading |= 4, Vm(o, n.precedence, e), t.instance = o;
			case "script": return o = Rm(n.src), (a = e.querySelector(zm(o))) ? (t.instance = a, Rt(a), a) : (r = n, (a = vm.get(o)) && (r = T({}, n), Um(r, a)), e = e.ownerDocument || e, a = e.createElement("script"), Rt(a), np(a, "link", r), e.head.appendChild(a), t.instance = a);
			case "void": return null;
			default: throw Error(i(443, t.type));
		}
		else t.type === "stylesheet" && !(t.state.loading & 4) && (r = t.instance, t.state.loading |= 4, Vm(r, n.precedence, e));
		return t.instance;
	}
	function Vm(e, t, n) {
		for (var r = n.querySelectorAll("link[rel=\"stylesheet\"][data-precedence],style[data-precedence]"), i = r.length ? r[r.length - 1] : null, a = i, o = 0; o < r.length; o++) {
			var s = r[o];
			if (s.dataset.precedence === t) a = s;
			else if (a !== i) break;
		}
		a ? a.parentNode.insertBefore(e, a.nextSibling) : (t = n.nodeType === 9 ? n.head : n, t.insertBefore(e, t.firstChild));
	}
	function Hm(e, t) {
		e.crossOrigin ??= t.crossOrigin, e.referrerPolicy ??= t.referrerPolicy, e.title ??= t.title;
	}
	function Um(e, t) {
		e.crossOrigin ??= t.crossOrigin, e.referrerPolicy ??= t.referrerPolicy, e.integrity ??= t.integrity;
	}
	var Wm = null;
	function Gm(e, t, n) {
		if (Wm === null) {
			var r = /* @__PURE__ */ new Map(), i = Wm = /* @__PURE__ */ new Map();
			i.set(n, r);
		} else i = Wm, r = i.get(n), r || (r = /* @__PURE__ */ new Map(), i.set(n, r));
		if (r.has(e)) return r;
		for (r.set(e, null), n = n.getElementsByTagName(e), i = 0; i < n.length; i++) {
			var a = n[i];
			if (!(a[jt] || a[wt] || e === "link" && a.getAttribute("rel") === "stylesheet") && a.namespaceURI !== "http://www.w3.org/2000/svg") {
				var o = a.getAttribute(t) || "";
				o = e + o;
				var s = r.get(o);
				s ? s.push(a) : r.set(o, [a]);
			}
		}
		return r;
	}
	function Km(e, t, n) {
		e = e.ownerDocument || e, e.head.insertBefore(n, t === "title" ? e.querySelector("head > title") : null);
	}
	function qm(e, t, n) {
		if (n === 1 || t.itemProp != null) return !1;
		switch (e) {
			case "meta":
			case "title": return !0;
			case "style":
				if (typeof t.precedence != "string" || typeof t.href != "string" || t.href === "") break;
				return !0;
			case "link":
				if (typeof t.rel != "string" || typeof t.href != "string" || t.href === "" || t.onLoad || t.onError) break;
				return t.rel !== "stylesheet" || (e = t.disabled, typeof t.precedence == "string" && e == null);
			case "script": if (t.async && typeof t.async != "function" && typeof t.async != "symbol" && !t.onLoad && !t.onError && t.src && typeof t.src == "string") return !0;
		}
		return !1;
	}
	function Jm(e, t) {
		return e === "img" && t.src != null && t.src !== "" && t.onLoad == null && t.loading !== "lazy";
	}
	function Ym(e) {
		return !(e.type === "stylesheet" && !(e.state.loading & 3));
	}
	function Xm(e) {
		return (e.width || 100) * (e.height || 100) * (typeof devicePixelRatio == "number" ? devicePixelRatio : 1) * .25;
	}
	function Zm(e, t) {
		typeof t.decode == "function" && (e.imgCount++, t.complete || (e.imgBytes += Xm(t), e.suspenseyImages.push(t)), e = rh.bind(e), t.decode().then(e, e));
	}
	function Qm(e, t, n, r) {
		if (n.type === "stylesheet" && (typeof r.media != "string" || !1 !== matchMedia(r.media).matches) && !(n.state.loading & 4)) {
			if (n.instance === null) {
				var i = Pm(r.href), a = t.querySelector(Fm(i));
				if (a) {
					t = a._p, typeof t == "object" && t && typeof t.then == "function" && (e.count++, e = nh.bind(e), t.then(e, e)), n.state.loading |= 4, n.instance = a, Rt(a);
					return;
				}
				a = t.ownerDocument || t, r = Im(r), (i = vm.get(i)) && Hm(r, i), a = a.createElement("link"), Rt(a);
				var o = a;
				o._p = new Promise(function(e, t) {
					o.onload = e, o.onerror = t;
				}), np(a, "link", r), n.instance = a;
			}
			e.stylesheets === null && (e.stylesheets = /* @__PURE__ */ new Map()), e.stylesheets.set(n, t), (t = n.state.preload) && !(n.state.loading & 3) && (e.count++, n = nh.bind(e), t.addEventListener("load", n), t.addEventListener("error", n));
		}
	}
	var $m = 0;
	function eh(e, t) {
		return e.stylesheets && e.count === 0 && ah(e, e.stylesheets), 0 < e.count || 0 < e.imgCount ? function(n) {
			var r = setTimeout(function() {
				if (e.stylesheets && ah(e, e.stylesheets), e.unsuspend) {
					var t = e.unsuspend;
					e.unsuspend = null, t();
				}
			}, 6e4 + t);
			0 < e.imgBytes && $m === 0 && ($m = 62500 * op());
			var i = setTimeout(function() {
				if (e.waitingForImages = !1, e.count === 0 && (e.stylesheets && ah(e, e.stylesheets), e.unsuspend)) {
					var t = e.unsuspend;
					e.unsuspend = null, t();
				}
			}, (e.imgBytes > $m ? 50 : 800) + t);
			return e.unsuspend = n, function() {
				e.unsuspend = null, clearTimeout(r), clearTimeout(i);
			};
		} : null;
	}
	function th(e) {
		if (e.count === 0 && (e.imgCount === 0 || !e.waitingForImages)) {
			if (e.stylesheets) ah(e, e.stylesheets);
			else if (e.unsuspend) {
				var t = e.unsuspend;
				e.unsuspend = null, t();
			}
		}
	}
	function nh() {
		this.count--, th(this);
	}
	function rh() {
		this.imgCount--, th(this);
	}
	var ih = null;
	function ah(e, t) {
		e.stylesheets = null, e.unsuspend !== null && (e.count++, ih = /* @__PURE__ */ new Map(), t.forEach(oh, e), ih = null, nh.call(e));
	}
	function oh(e, t) {
		if (!(t.state.loading & 4)) {
			var n = ih.get(e);
			if (n) var r = n.get(null);
			else {
				n = /* @__PURE__ */ new Map(), ih.set(e, n);
				for (var i = e.querySelectorAll("link[data-precedence],style[data-precedence]"), a = 0; a < i.length; a++) {
					var o = i[a];
					(o.nodeName === "LINK" || o.getAttribute("media") !== "not all") && (n.set(o.dataset.precedence, o), r = o);
				}
				r && n.set(null, r);
			}
			i = t.instance, o = i.getAttribute("data-precedence"), a = n.get(o) || r, a === r && n.set(null, i), n.set(o, i), this.count++, r = nh.bind(this), i.addEventListener("load", r), i.addEventListener("error", r), a ? a.parentNode.insertBefore(i, a.nextSibling) : (e = e.nodeType === 9 ? e.head : e, e.insertBefore(i, e.firstChild)), t.state.loading |= 4;
		}
	}
	var sh = {
		$$typeof: A,
		Provider: null,
		Consumer: null,
		_currentValue: _e,
		_currentValue2: _e,
		_threadCount: 0
	};
	function ch(e, t, n, r, i, a, o, s, c) {
		this.tag = 1, this.containerInfo = e, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = -1, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = pt(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = pt(0), this.hiddenUpdates = pt(null), this.identifierPrefix = r, this.onUncaughtError = i, this.onCaughtError = a, this.onRecoverableError = o, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = c, this.transitionTypes = null, this.incompleteTransitions = /* @__PURE__ */ new Map();
	}
	function lh(e, t, n, r, i, a, o, s, c, l, u, d) {
		return e = new ch(e, t, n, o, c, l, u, d, s), t = 1, !0 === a && (t |= 24), a = Mi(3, null, null, t), e.current = a, a.stateNode = e, t = ja(), t.refCount++, e.pooledCache = t, t.refCount++, a.memoizedState = {
			element: r,
			isDehydrated: n,
			cache: t
		}, mo(a), e;
	}
	function uh(e) {
		return e ? (e = Ai, e) : Ai;
	}
	function dh(e, t, n, r, i, a) {
		i = uh(i), r.context === null ? r.context = i : r.pendingContext = i, r = go(t), r.payload = { element: n }, a = a === void 0 ? null : a, a !== null && (r.callback = a), n = _o(e, r, t), n !== null && (Pd(n, e, t), vo(n, e, t));
	}
	function fh(e, t) {
		if (e = e.memoizedState, e !== null && e.dehydrated !== null) {
			var n = e.retryLane;
			e.retryLane = n !== 0 && n < t ? n : t;
		}
	}
	function ph(e, t) {
		fh(e, t), (e = e.alternate) && fh(e, t);
	}
	function mh(e) {
		if (e.tag === 13 || e.tag === 31) {
			var t = Di(e, 67108864);
			t !== null && Pd(t, e, 67108864), ph(e, 67108864);
		}
	}
	function hh(e) {
		if (e.tag === 13 || e.tag === 31) {
			var t = jd();
			t = yt(t);
			var n = Di(e, t);
			n !== null && Pd(n, e, t), ph(e, t);
		}
	}
	var gh = !0;
	function _h(e, t, n, r) {
		var i = P.T;
		P.T = null;
		var a = F.p;
		try {
			F.p = 2, yh(e, t, n, r);
		} finally {
			F.p = a, P.T = i;
		}
	}
	function vh(e, t, n, r) {
		var i = P.T;
		P.T = null;
		var a = F.p;
		try {
			F.p = 8, yh(e, t, n, r);
		} finally {
			F.p = a, P.T = i;
		}
	}
	function yh(e, t, n, r) {
		if (gh) {
			var i = bh(r);
			if (i === null) Kf(e, t, r, xh, n), Mh(e, r);
			else if (Ph(i, e, t, n, r)) r.stopPropagation();
			else if (Mh(e, r), t & 4 && -1 < jh.indexOf(e)) {
				for (; i !== null;) {
					var a = Ft(i);
					if (a !== null) switch (a.tag) {
						case 3:
							if (a = a.stateNode, a.current.memoizedState.isDehydrated) {
								var o = st(a.pendingLanes);
								if (o !== 0) {
									var s = a;
									for (s.pendingLanes |= 2, s.entangledLanes |= 2; o;) {
										var c = 1 << 31 - et(o);
										s.entanglements[1] |= c, o &= ~c;
									}
									Ef(a), !(K & 6) && (gd = He() + 500, Df(0, !1));
								}
							}
							break;
						case 31:
						case 13: s = Di(a, 2), s !== null && Pd(s, a, 2), zd(), ph(a, 2);
					}
					if (a = bh(r), a === null && Kf(e, t, r, xh, n), a === i) break;
					i = a;
				}
				i !== null && r.stopPropagation();
			} else Kf(e, t, r, null, n);
		}
	}
	function bh(e) {
		return e = xn(e), Sh(e);
	}
	var xh = null;
	function Sh(e) {
		if (xh = null, e = Pt(e), e !== null) {
			var t = o(e);
			if (t === null) e = null;
			else {
				var n = t.tag;
				if (n === 13) {
					if (e = s(t), e !== null) return e;
					e = null;
				} else if (n === 31) {
					if (e = c(t), e !== null) return e;
					e = null;
				} else if (n === 3) {
					if (t.stateNode.current.memoizedState.isDehydrated) return t.tag === 3 ? t.stateNode.containerInfo : null;
					e = null;
				} else t !== e && (e = null);
			}
		}
		return xh = e, null;
	}
	function Ch(e) {
		switch (e) {
			case "beforetoggle":
			case "cancel":
			case "click":
			case "close":
			case "contextmenu":
			case "copy":
			case "cut":
			case "auxclick":
			case "dblclick":
			case "dragend":
			case "dragstart":
			case "drop":
			case "focusin":
			case "focusout":
			case "input":
			case "invalid":
			case "keydown":
			case "keypress":
			case "keyup":
			case "mousedown":
			case "mouseup":
			case "paste":
			case "pause":
			case "play":
			case "pointercancel":
			case "pointerdown":
			case "pointerup":
			case "ratechange":
			case "reset":
			case "seeked":
			case "submit":
			case "toggle":
			case "touchcancel":
			case "touchend":
			case "touchstart":
			case "volumechange":
			case "change":
			case "selectionchange":
			case "textInput":
			case "compositionstart":
			case "compositionend":
			case "compositionupdate":
			case "beforeblur":
			case "afterblur":
			case "beforeinput":
			case "blur":
			case "fullscreenchange":
			case "fullscreenerror":
			case "focus":
			case "hashchange":
			case "popstate":
			case "select":
			case "selectstart": return 2;
			case "drag":
			case "dragenter":
			case "dragexit":
			case "dragleave":
			case "dragover":
			case "mousemove":
			case "mouseout":
			case "mouseover":
			case "pointermove":
			case "pointerout":
			case "pointerover":
			case "resize":
			case "scroll":
			case "touchmove":
			case "wheel":
			case "mouseenter":
			case "mouseleave":
			case "pointerenter":
			case "pointerleave": return 8;
			case "message": switch (Ue()) {
				case We: return 2;
				case Ge: return 8;
				case Ke:
				case qe: return 32;
				case Je: return 268435456;
				default: return 32;
			}
			default: return 32;
		}
	}
	var wh = !1, Th = null, Eh = null, Dh = null, Oh = /* @__PURE__ */ new Map(), kh = /* @__PURE__ */ new Map(), Ah = [], jh = "mousedown mouseup touchcancel touchend touchstart auxclick dblclick pointercancel pointerdown pointerup dragend dragstart drop compositionend compositionstart keydown keypress keyup input textInput copy cut paste click change contextmenu reset".split(" ");
	function Mh(e, t) {
		switch (e) {
			case "focusin":
			case "focusout":
				Th = null;
				break;
			case "dragenter":
			case "dragleave":
				Eh = null;
				break;
			case "mouseover":
			case "mouseout":
				Dh = null;
				break;
			case "pointerover":
			case "pointerout":
				Oh.delete(t.pointerId);
				break;
			case "gotpointercapture":
			case "lostpointercapture": kh.delete(t.pointerId);
		}
	}
	function Nh(e, t, n, r, i, a) {
		return e === null || e.nativeEvent !== a ? (e = {
			blockedOn: t,
			domEventName: n,
			eventSystemFlags: r,
			nativeEvent: a,
			targetContainers: [i]
		}, t !== null && (t = Ft(t), t !== null && mh(t)), e) : (e.eventSystemFlags |= r, t = e.targetContainers, i !== null && t.indexOf(i) === -1 && t.push(i), e);
	}
	function Ph(e, t, n, r, i) {
		switch (t) {
			case "focusin": return Th = Nh(Th, e, t, n, r, i), !0;
			case "dragenter": return Eh = Nh(Eh, e, t, n, r, i), !0;
			case "mouseover": return Dh = Nh(Dh, e, t, n, r, i), !0;
			case "pointerover":
				var a = i.pointerId;
				return Oh.set(a, Nh(Oh.get(a) || null, e, t, n, r, i)), !0;
			case "gotpointercapture": return a = i.pointerId, kh.set(a, Nh(kh.get(a) || null, e, t, n, r, i)), !0;
		}
		return !1;
	}
	function Fh(e) {
		var t = Pt(e.target);
		if (t !== null) {
			var n = o(t);
			if (n !== null) {
				if (t = n.tag, t === 13) {
					if (t = s(n), t !== null) {
						e.blockedOn = t, St(e.priority, function() {
							hh(n);
						});
						return;
					}
				} else if (t === 31) {
					if (t = c(n), t !== null) {
						e.blockedOn = t, St(e.priority, function() {
							hh(n);
						});
						return;
					}
				} else if (t === 3 && n.stateNode.current.memoizedState.isDehydrated) {
					e.blockedOn = n.tag === 3 ? n.stateNode.containerInfo : null;
					return;
				}
			}
		}
		e.blockedOn = null;
	}
	function Ih(e) {
		if (e.blockedOn !== null) return !1;
		for (var t = e.targetContainers; 0 < t.length;) {
			var n = bh(e.nativeEvent);
			if (n === null) {
				n = e.nativeEvent;
				var r = new n.constructor(n.type, n);
				bn = r, n.target.dispatchEvent(r), bn = null;
			} else return t = Ft(n), t !== null && mh(t), e.blockedOn = n, !1;
			t.shift();
		}
		return !0;
	}
	function Lh(e, t, n) {
		Ih(e) && n.delete(t);
	}
	function Rh() {
		wh = !1, Th !== null && Ih(Th) && (Th = null), Eh !== null && Ih(Eh) && (Eh = null), Dh !== null && Ih(Dh) && (Dh = null), Oh.forEach(Lh), kh.forEach(Lh);
	}
	function zh(e, n) {
		e.blockedOn === n && (e.blockedOn = null, wh || (wh = !0, t.unstable_scheduleCallback(t.unstable_NormalPriority, Rh)));
	}
	var Bh = null;
	function Vh(e) {
		Bh !== e && (Bh = e, t.unstable_scheduleCallback(t.unstable_NormalPriority, function() {
			Bh === e && (Bh = null);
			for (var t = 0; t < e.length; t += 3) {
				var n = e[t], r = e[t + 1], i = e[t + 2];
				if (typeof r != "function") {
					if (Sh(r || n) === null) continue;
					break;
				}
				var a = Ft(n);
				a !== null && (e.splice(t, 3), t -= 3, ec(a, {
					pending: !0,
					data: i,
					method: n.method,
					action: r
				}, r, i));
			}
		}));
	}
	function Hh(e) {
		function t(t) {
			return zh(t, e);
		}
		Th !== null && zh(Th, e), Eh !== null && zh(Eh, e), Dh !== null && zh(Dh, e), Oh.forEach(t), kh.forEach(t);
		for (var n = 0; n < Ah.length; n++) {
			var r = Ah[n];
			r.blockedOn === e && (r.blockedOn = null);
		}
		for (; 0 < Ah.length && (n = Ah[0], n.blockedOn === null);) Fh(n), n.blockedOn === null && Ah.shift();
		if (n = (e.ownerDocument || e).$$reactFormReplay, n != null) for (r = 0; r < n.length; r += 3) {
			var i = n[r], a = n[r + 1], o = i[Tt] || null;
			if (typeof a == "function") o || Vh(n);
			else if (o) {
				var s = null;
				if (a && a.hasAttribute("formAction")) {
					if (i = a, o = a[Tt] || null) s = o.formAction;
					else if (Sh(i) !== null) continue;
				} else s = o.action;
				typeof s == "function" ? n[r + 1] = s : (n.splice(r, 3), r -= 3), Vh(n);
			}
		}
	}
	function Uh() {
		function e(e) {
			e.canIntercept && e.info === "react-transition" && e.intercept({
				handler: function() {
					return new Promise(function(e) {
						return i = e;
					});
				},
				focusReset: "manual",
				scroll: "manual"
			});
		}
		function t() {
			i !== null && (i(), i = null), r || setTimeout(n, 20);
		}
		function n() {
			if (!r && !navigation.transition) {
				var e = navigation.currentEntry;
				e && e.url != null && navigation.navigate(e.url, {
					state: e.getState(),
					info: "react-transition",
					history: "replace"
				});
			}
		}
		if (typeof navigation == "object") {
			var r = !1, i = null;
			return navigation.addEventListener("navigate", e), navigation.addEventListener("navigatesuccess", t), navigation.addEventListener("navigateerror", t), setTimeout(n, 100), function() {
				r = !0, navigation.removeEventListener("navigate", e), navigation.removeEventListener("navigatesuccess", t), navigation.removeEventListener("navigateerror", t), i !== null && (i(), i = null);
			};
		}
	}
	function Wh(e) {
		this._internalRoot = e;
	}
	Gh.prototype.render = Wh.prototype.render = function(e) {
		var t = this._internalRoot;
		if (t === null) throw Error(i(409));
		dh(t.current, jd(), e, t, null, null);
	}, Gh.prototype.unmount = Wh.prototype.unmount = function() {
		var e = this._internalRoot;
		if (e !== null) {
			this._internalRoot = null;
			var t = e.containerInfo;
			dh(e.current, 2, null, e, null, null), zd(), t[Et] = null;
		}
	};
	function Gh(e) {
		this._internalRoot = e;
	}
	Gh.prototype.unstable_scheduleHydration = function(e) {
		if (e) {
			var t = xt();
			e = {
				blockedOn: null,
				target: e,
				priority: t
			};
			for (var n = 0; n < Ah.length && t !== 0 && t < Ah[n].priority; n++);
			Ah.splice(n, 0, e), n === 0 && Fh(e);
		}
	};
	var Kh = n.version;
	if (Kh !== "19.3.1") throw Error(i(527, Kh, "19.3.1"));
	F.findDOMNode = function(e) {
		var t = e._reactInternals;
		if (t === void 0) throw typeof e.render == "function" ? Error(i(188)) : (e = Object.keys(e).join(","), Error(i(268, e)));
		return e = d(t), e = e === null ? null : p(e), e = e === null ? null : e.stateNode, e;
	};
	var qh = {
		bundleType: 0,
		version: "19.3.1",
		rendererPackageName: "react-dom",
		currentDispatcherRef: P,
		reconcilerVersion: "19.3.1"
	};
	if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u") {
		var Jh = __REACT_DEVTOOLS_GLOBAL_HOOK__;
		if (!Jh.isDisabled && Jh.supportsFiber) try {
			Ze = Jh.inject(qh), Qe = Jh;
		} catch {}
	}
	e.createRoot = function(e, t) {
		if (!a(e)) throw Error(i(299));
		var n = !1, r = "", o = Cc, s = wc, c = Tc;
		return t != null && (!0 === t.unstable_strictMode && (n = !0), t.identifierPrefix !== void 0 && (r = t.identifierPrefix), t.onUncaughtError !== void 0 && (o = t.onUncaughtError), t.onCaughtError !== void 0 && (s = t.onCaughtError), t.onRecoverableError !== void 0 && (c = t.onRecoverableError)), t = lh(e, 1, !1, null, null, n, r, null, o, s, c, Uh), e[Et] = t.current, Wf(e), new Wh(t);
	};
})), g = /* @__PURE__ */ o(((e, t) => {
	function n() {
		if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u" && typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE == "function") try {
			__REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(n);
		} catch (e) {
			console.error(e);
		}
	}
	n(), t.exports = h();
})), _ = /* @__PURE__ */ c(u(), 1), v = g(), y = Object.freeze([
	{
		id: "shinon",
		role: "orchestrator",
		name: "Shinon",
		tone: "trocken",
		accent: "#6ef7c8",
		perspective: "Die Orchestratorin",
		aliases: ["legacy-shinon"]
	},
	{
		id: "vannon",
		role: "main",
		name: "Vannon",
		tone: "handwerklich",
		accent: "#ffae82",
		perspective: "Der Schmiedemeister",
		aliases: ["legacy-vannon"]
	},
	{
		id: "lhytaria",
		role: "editor",
		name: "Lhytaria",
		tone: "bestimmt",
		accent: "#c29bff",
		perspective: "Die Edit-Expertin",
		aliases: ["legacy-lhytaria"]
	},
	{
		id: "lillith",
		role: "evil-twin",
		name: "Lillith",
		tone: "spoettisch",
		accent: "#ff5cae",
		perspective: "The Evil Rein",
		aliases: ["legacy-lillith"]
	},
	{
		id: "jenova",
		role: "crosscheck",
		name: "Jenova",
		tone: "trocken",
		accent: "#78c8ff",
		perspective: "Die Zeugin mit zwei Blicken",
		aliases: ["legacy-jenova"]
	}
]), b = new Map(y.map((e) => [e.role, e])), x = Object.freeze({
	"department-manager": {
		name: "Aoi",
		tone: "bestimmt"
	},
	"team-lead": {
		name: "Ren",
		tone: "knapp"
	},
	thinker: {
		name: "Sora",
		tone: "neugierig"
	},
	atomizer: {
		name: "Mio",
		tone: "schnell"
	},
	"static-analyst": {
		name: "Hana",
		tone: "ruhig"
	},
	"test-agent": {
		name: "Rin",
		tone: "spielerisch"
	},
	"art-director": {
		name: "Mira",
		tone: "neugierig"
	},
	runner: {
		name: "Fenn",
		tone: "ruhig"
	}
}), S = Object.freeze(Object.fromEntries(y.flatMap((e) => (e.aliases || []).map((t) => [t, e.role])))), ee = Object.freeze({ kuro: "orchestrator" }), C = Object.freeze({
	...S,
	...ee
}), w = Object.freeze({
	"department-manager": "#a58cff",
	"team-lead": "#ff9d6e",
	thinker: "#7fb2ff",
	atomizer: "#ff9ec4",
	"static-analyst": "#a8e6cf",
	"test-agent": "#ffc9a8",
	"code-searcher": "#8ae0a8",
	"code-researcher": "#e8c79a",
	basher: "#d98c6a",
	compress: "#b9c6d8",
	distill: "#e0a95e",
	"export-mapper": "#8f9cff",
	"file-picker": "#d8b46a",
	"function-mapper": "#6ad4e0",
	gate: "#e06a5e",
	harden: "#a9b4c2",
	harvest: "#9fd66a",
	kontext: "#b08ae0",
	"post-commit": "#c9a77a",
	preflight: "#e0d06a",
	publish: "#7aa8e0",
	reason: "#b79ae0",
	"red-team": "#ff7a6e",
	synthesize: "#6ae0c0",
	"git-scout": "#8ae0a8",
	"git-rebaser": "#d98c6a",
	"git-conflict-thinker": "#b79ae0",
	"git-integrator": "#c9a77a",
	runner: "#c9b8a0"
}), te = Object.freeze({
	...Object.fromEntries(Object.entries(x).map(([e, t]) => [e, {
		name: t.name,
		tone: t.tone,
		accent: w[e]
	}])),
	...Object.fromEntries(y.map((e) => [e.role, {
		name: e.name,
		tone: e.tone,
		accent: e.accent,
		perspective: e.perspective,
		portrait: e.id
	}]))
});
Object.freeze([
	...y.map((e) => e.role),
	...Object.keys(x),
	...Object.keys(S)
]), Object.freeze({
	orchestrator: Object.freeze(["Kuro"]),
	editor: Object.freeze(["Yui"]),
	crosscheck: Object.freeze(["Nao"])
});
var T = Object.freeze({
	"department-manager": "department-manager",
	"team-lead": "team-lead",
	thinker: "thinker",
	atomizer: "atomizer",
	"art-director": "runner",
	"static-analyst": "static-analyst",
	"test-agent": "test-agent",
	"code-searcher": "code-searcher",
	"code-researcher": "code-researcher",
	basher: "basher",
	compress: "compress",
	distill: "distill",
	"export-mapper": "export-mapper",
	"file-picker": "file-picker",
	"function-mapper": "function-mapper",
	gate: "gate",
	harden: "harden",
	harvest: "harvest",
	kontext: "kontext",
	"post-commit": "post-commit",
	preflight: "preflight",
	publish: "publish",
	reason: "reason",
	"red-team": "red-team",
	synthesize: "synthesize",
	"git-scout": "code-searcher",
	"git-rebaser": "basher",
	"git-conflict-thinker": "reason",
	"git-integrator": "post-commit",
	runner: "runner"
}), E = Object.freeze({
	...T,
	...Object.fromEntries(y.map((e) => [e.role, e.id])),
	...Object.fromEntries(Object.entries(S).map(([e, t]) => [e, b.get(t)?.id || t]))
}), D = Object.freeze([.../* @__PURE__ */ new Set([
	...y.map((e) => e.id),
	...Object.values(E),
	"runner"
])]), O = Object.freeze({
	shinon: {
		archetype: "Sukkubus-Orchestratorin",
		marks: [
			"Elfenbeinhörner",
			"gefaltete Fledermausflügel",
			"grüne Dirigierfäden"
		]
	},
	vannon: {
		archetype: "Schmiedemeister",
		marks: [
			"rußiges Stirnband",
			"Schutzbrille im Haar",
			"Hammer mit Funken"
		]
	},
	lhytaria: {
		archetype: "Uhrwerk-Androidin",
		marks: [
			"Segmentnähte im Porzellangesicht",
			"Messingzahnrad an der Schläfe",
			"silberne Pinzette"
		]
	},
	lillith: {
		archetype: "Teufelsmädchen",
		marks: [
			"zwei rote Hörner",
			"Spatenschwanz",
			"einzelner Fangzahn"
		]
	},
	jenova: {
		archetype: "Spiegelzeugin",
		marks: [
			"Silberhaar mit rosafarbenem Schimmer",
			"Heterochromie aus Rot und Grau",
			"rot-schwarze Reißverschlussjacke"
		]
	},
	"department-manager": {
		archetype: "Drachenblut-Quartiermeisterin",
		marks: [
			"Drachenschuppen-Schulter",
			"bernsteinfarbene Augen",
			"Buch am Gürtel"
		]
	},
	"team-lead": {
		archetype: "Zwergen-Feldwebel",
		marks: [
			"Kupferbart mit Ringen",
			"Signalpfeife im Mundwinkel",
			"eiserner Halsreif"
		]
	},
	thinker: {
		archetype: "Orakel",
		marks: [
			"milchige Augen",
			"Mondsichel-Reif",
			"schwebende Tintentropfen"
		]
	},
	atomizer: {
		archetype: "Alchemistin",
		marks: [
			"Messingbrille mit grünen Gläsern",
			"Brandnarbe an der Schläfe",
			"Glasretorte"
		]
	},
	"static-analyst": {
		archetype: "Runenleserin",
		marks: [
			"Runen auf der Wange",
			"Kette aus Rechenpfennigen",
			"schwerer Foliant"
		]
	},
	"test-agent": {
		archetype: "Golem-Tüftlerin",
		marks: [
			"Lehmgolem auf der Schulter",
			"Meißel in der Hand",
			"geflickte Schürze"
		]
	},
	"code-searcher": {
		archetype: "Spurenleserin",
		marks: [
			"Federkapuze",
			"Narbe über der Nase",
			"Messingfernrohr"
		]
	},
	"code-researcher": {
		archetype: "Archivmagier",
		marks: [
			"Halbmondbrille",
			"Eule auf der Schulter",
			"Tintenfinger"
		]
	},
	basher: {
		archetype: "Ork-Schmied",
		marks: [
			"Stoßzähne",
			"graugrüne Haut",
			"Eisenkette"
		]
	},
	compress: {
		archetype: "Gargoyle",
		marks: [
			"einzelnes Stirnhorn",
			"grün glühende Steinrisse",
			"gefaltete Steinflügel"
		]
	},
	distill: {
		archetype: "Hexe",
		marks: [
			"Spitzhut mit Amuletten",
			"schwarze Katze",
			"Kupferkessel"
		]
	},
	"export-mapper": {
		archetype: "Kartograf",
		marks: [
			"Sternkarte",
			"Messingsextant",
			"Narbe an der Braue"
		]
	},
	"file-picker": {
		archetype: "Schlüsselmeisterin",
		marks: [
			"Rabenfederumhang",
			"Schlüsselring",
			"weiße Haarsträhne"
		]
	},
	"function-mapper": {
		archetype: "Spinnmagierin",
		marks: [
			"Mottenflügel hinter den Ohren",
			"Silberfäden",
			"Nadel am Gürtel"
		]
	},
	gate: {
		archetype: "Torwächter-Troll",
		marks: [
			"moosgrüne Steinhaut",
			"übergroßer Tor-Schlüssel",
			"Handlaterne"
		]
	},
	harden: {
		archetype: "Walküre",
		marks: [
			"geflügelter Helm",
			"blonder Zopf",
			"Rundschild auf dem Rücken"
		]
	},
	harvest: {
		archetype: "Druidin",
		marks: [
			"Hirschgeweih",
			"Moosumhang",
			"Schale mit leuchtenden Samen"
		]
	},
	kontext: {
		archetype: "Sphinx",
		marks: [
			"Löwenohren",
			"Federkranz",
			"Schriftrolle"
		]
	},
	"post-commit": {
		archetype: "Zeitmönch",
		marks: [
			"Uhr-Tätowierung am Kopf",
			"Sanduhr am Hals",
			"Zahnrad-Rosenkranz"
		]
	},
	preflight: {
		archetype: "Greifenreiterin",
		marks: [
			"Feder-Schulterplatte",
			"Fliegerbrille",
			"Windnarbe"
		]
	},
	publish: {
		archetype: "Herold",
		marks: [
			"Federhut",
			"Messingtrompete",
			"Wappenrock mit grünem Zeichen"
		]
	},
	reason: {
		archetype: "Vampirgelehrter",
		marks: [
			"hoher Stehkragen",
			"blasse Haut",
			"Kelch mit dunklem Rot"
		]
	},
	"red-team": {
		archetype: "Schattenassassine",
		marks: [
			"rote Halbmaske",
			"zwei Dolche",
			"zerrissener roter Schal"
		]
	},
	synthesize: {
		archetype: "Chimärenbeschwörerin",
		marks: [
			"verschiedenfarbige Augen",
			"zwei schwebende Leuchtkugeln",
			"genähter Lederkragen"
		]
	},
	runner: {
		archetype: "Kobold-Bote",
		marks: [
			"große Fledermausohren",
			"Ledertasche über der Brust",
			"geschuppte Unterarme"
		]
	}
}), ne = Object.freeze([
	"orchestrator",
	"department-manager",
	"team-lead",
	"thinker",
	"atomizer",
	"editor",
	"crosscheck",
	"static-analyst",
	"test-agent"
].map((e) => ({
	role: e,
	name: M(e),
	accent: oe(e),
	portrait: ae(E[e])
})));
new Map(ne.map((e, t) => [e.role, t]));
var re = 12;
Object.freeze({
	trocken: "sachlich",
	bestimmt: "knapp",
	knapp: "knapp",
	neugierig: "sachlich",
	schnell: "knapp",
	handwerklich: "warm",
	spoettisch: "sarkastisch",
	ruhig: "sachlich",
	spielerisch: "warm"
});
function ie(e) {
	let t = String(e ?? ""), n = 0;
	for (let e of t) n = n * 31 + e.charCodeAt(0) >>> 0;
	return n;
}
function k(e) {
	let t = String(e || "").trim().toLowerCase();
	return C[t] || t;
}
function A(e) {
	let t = k(e);
	return E[t] || D[ie(t) % D.length];
}
function ae(e) {
	return "/ui/agent-" + (D.includes(e) ? e : "runner") + ".png";
}
function j(e) {
	return ae(A(e));
}
function oe(e) {
	let t = k(e);
	return te[t]?.accent || w[t] || [
		"#6ef7c8",
		"#c29bff",
		"#ffae82",
		"#78c8ff",
		"#ff9ec4",
		"#a8e6cf",
		"#ffe08a",
		"#d8b4ff",
		"#ffc9a8",
		"#8ae0a8",
		"#b9c6d8",
		"#e0a95e"
	][ie(t) % re];
}
function M(e) {
	let t = k(e);
	return te[t]?.name || O[E[t]]?.archetype || String(e || "");
}
function se(e) {
	return te[k(e)]?.tone || "trocken";
}
function ce(e) {
	let t = String(e || "").trim(), n = k(t), r = te[n] || null;
	return {
		role: t,
		canonicalRole: n,
		name: M(t),
		tone: r?.tone || "trocken",
		accent: r?.accent || oe(t),
		portrait: A(t),
		perspective: r?.perspective || "",
		legacy: t !== n && !!r
	};
}
var le = Object.freeze([
	"orchestrator",
	"legacy-shinon",
	"main",
	"legacy-vannon",
	"editor",
	"legacy-lhytaria",
	"evil-twin",
	"legacy-lillith"
]);
function ue(e) {
	let t = String(e || "");
	if (!le.includes(t)) return null;
	let n = ce(t);
	return Object.freeze({
		id: n.portrait,
		role: t,
		name: n.name,
		accent: n.accent,
		perspective: n.perspective
	});
}
Object.freeze(Object.fromEntries(le.map((e) => [e, ue(e)])));
// factory/web/neu/status-taxonomy.mjs
var de = /* @__PURE__ */ new Set(["running", "claimed"]), fe = /* @__PURE__ */ new Set(["queued", "waiting"]);
function N(e) {
	let t = String(e || "");
	return de.has(t) ? "laeuft" : fe.has(t) ? "wartet" : t === "blocked" ? "blockiert" : t === "complete" || t === "done" ? "fertig" : t === "failed" || t === "cancelled" || t === "complete_with_errors" ? "fehler" : "sonstig";
}
function pe(e, t) {
	let n = e?.lastActivityAt || e?.startedAt || e?.createdAt || null;
	if (!n) return null;
	let r = Date.parse(n);
	return Number.isFinite(r) ? Math.max(0, Math.floor((t - r) / 1e3)) : null;
}
function me(e) {
	if (e == null || !Number.isFinite(e)) return "unbekannt";
	let t = Math.floor(e / 60), n = e % 60;
	return t > 0 ? `${t}:${String(n).padStart(2, "0")}` : `${n}s`;
}
function he(e, t = Date.now()) {
	let n = String(e?.state || ""), r = N(n), i = pe(e, t);
	if (r === "wartet") return {
		kind: "waiting",
		label: "Wartend",
		tone: "wait",
		symbol: "⏳",
		detail: i === null ? "Zeit unbekannt" : `seit ${me(i)}`
	};
	if (r === "laeuft") return e?.lastActivityAt && i !== null && i > 120 ? {
		kind: "stale",
		label: "Veraltet-getrennt",
		tone: "",
		symbol: "◌",
		detail: `Letzte Aktivität vor ${me(i)}`
	} : {
		kind: "running",
		label: "Läuft",
		tone: "run",
		symbol: "▸",
		detail: i === null ? "Startzeit unbekannt" : `läuft seit ${me(i)}`
	};
	if (r === "blockiert") return {
		kind: "blocked",
		label: "Blockiert",
		tone: "wait",
		symbol: "⚠",
		detail: e?.error ? `Grund: ${String(e.error).slice(0, 160)}` : "Grund unbekannt"
	};
	if (r === "fehler") return {
		kind: "error",
		label: n === "cancelled" ? "Abgebrochen" : "Fehler",
		tone: "bad",
		symbol: "✗",
		detail: e?.error ? `Ursache: ${String(e.error).slice(0, 160)}` : "Ursache unbekannt"
	};
	if (r === "fertig") {
		let t = e?.evidenceCount ?? e?.contract?.evidence?.length ?? null;
		return typeof t == "number" && t > 0 ? {
			kind: "done-verified",
			label: "Fertig-geprüft",
			tone: "ok",
			symbol: "✓",
			detail: `${t} Beleg${t === 1 ? "" : "e"}`
		} : {
			kind: "done-unverified",
			label: "Fertig-unverifiziert",
			tone: "",
			symbol: "✓",
			detail: "Evidenz steht im Job-Detail"
		};
	}
	return {
		kind: "unknown",
		label: "Unbekannt",
		tone: "",
		symbol: "?",
		detail: n ? `Zustand: ${n}` : "Kein Zustand gemeldet"
	};
}
// factory/web/neu/api.js
var ge = /* @__PURE__ */ new Map();
function P(e, t = {}) {
	if (String(t.method || "GET").toUpperCase() === "GET" && !t.body) {
		let n = ge.get(e);
		if (n) return n;
		let r = F(e, t).finally(() => ge.delete(e));
		return ge.set(e, r), r;
	}
	return F(e, t);
}
async function F(e, t = {}) {
	let n = await fetch(e, {
		headers: { "Content-Type": "application/json" },
		...t
	}), r = await n.text(), i = null;
	try {
		i = r ? JSON.parse(r) : null;
	} catch {
		i = { error: r.slice(0, 300) };
	}
	if (!n.ok) {
		let e = Error(i?.error || `HTTP ${n.status}`);
		throw e.code = i?.code || String(n.status), e.feld = i?.feld, e;
	}
	return i;
}
var _e = 0, ve = 0, ye = null, be = null, xe = /* @__PURE__ */ new Set();
function I() {
	if (!(be || typeof EventSource > "u")) try {
		be = new EventSource("/api/events");
		let e = (t = !1) => {
			let n = Date.now();
			if (!t && n - ve < 800) ye ||= setTimeout(() => {
				ye = null, e(!0);
			}, 800 - (n - ve));
			else {
				ye &&= (clearTimeout(ye), null), ve = n, _e += 1;
				try {
					window.__factoryEventTicks = _e;
				} catch {}
				for (let e of xe) e(_e);
			}
		};
		be.onopen = () => e(!0), be.onmessage = (t) => {
			try {
				if (JSON.parse(t.data)?.replay) return;
			} catch {}
			e();
		};
	} catch {
		be = null;
	}
}
function Se() {
	let [e, t] = (0, _.useState)(_e);
	return (0, _.useEffect)(() => {
		I();
		let e = (e) => t(e);
		return xe.add(e), () => {
			xe.delete(e);
		};
	}, []), e;
}
function Ce(e, t = !0) {
	let n = Se(), [r, i] = (0, _.useState)({
		data: null,
		error: null,
		loading: !0
	}), a = (0, _.useRef)(!0), o = (0, _.useRef)(null), s = (0, _.useRef)(null);
	(0, _.useEffect)(() => {
		if (a.current = !0, !t || !e) return i((e) => ({
			...e,
			loading: !1
		})), () => {
			a.current = !1;
		};
		let n = async () => {
			try {
				let t = await P(e), n = JSON.stringify(t);
				a.current && n !== s.current ? (s.current = n, i({
					data: t,
					error: null,
					loading: !1
				})) : a.current && i((e) => e.error ? {
					data: t,
					error: null,
					loading: !1
				} : e);
			} catch (e) {
				a.current && i((t) => ({
					data: t.data,
					error: e.message,
					loading: !1
				}));
			}
		};
		return o.current = n, n(), () => {
			a.current = !1, o.current = null;
		};
	}, [e, t]);
	let c = (0, _.useRef)(n);
	return (0, _.useEffect)(() => {
		n !== c.current && (c.current = n, o.current?.());
	}, [n]), r;
}
var we = (e, t) => t ? `${e}${e.includes("?") ? "&" : "?"}sessionId=${encodeURIComponent(t)}` : e, Te = () => Ce("/api/health"), Ee = (e) => Ce(we("/api/status", e)), De = () => Ce("/api/status"), Oe = () => Ce("/api/progression"), ke = () => Ce("/api/coins?limit=20"), Ae = (e) => Ce(we("/api/board", e)), je = () => Ce("/api/forum?limit=12"), Me = () => Ce("/api/agents"), Ne = () => Ce("/api/escalations?state=open"), Pe = () => P("/api/config"), Fe = () => P("/api/providers"), Ie = () => P("/api/github/status"), Le = () => P("/api/github/oauth/start", {
	method: "POST",
	body: JSON.stringify({})
}), Re = () => P("/api/github/connect/gh", {
	method: "POST",
	body: JSON.stringify({})
}), ze = () => P("/api/github/logout", {
	method: "POST",
	body: JSON.stringify({})
}), Be = (e) => P("/api/jobs/" + encodeURIComponent(e)), Ve = (e) => P("/api/sessions", {
	method: "POST",
	body: JSON.stringify({
		name: e,
		project: "factory"
	})
}), He = (e) => P("/api/jobs", {
	method: "POST",
	body: JSON.stringify(e)
}), Ue = (e, t) => P("/api/sessions/" + encodeURIComponent(e) + "/swarm", {
	method: "POST",
	body: JSON.stringify(t)
}), We = (e, t) => P("/api/jobs/" + encodeURIComponent(e), {
	method: "PATCH",
	body: JSON.stringify({ priority: t })
}), Ge = (e, t) => P("/api/jobs/" + encodeURIComponent(e), {
	method: "PATCH",
	body: JSON.stringify({ task: t })
}), Ke = (e, t) => P("/api/jobs/" + encodeURIComponent(e) + "/message", {
	method: "POST",
	body: JSON.stringify({
		body: t,
		kind: "answer"
	})
}), qe = (e, t) => P("/api/jobs/" + encodeURIComponent(e) + "/cancel", {
	method: "POST",
	body: JSON.stringify({ reason: t })
}), Je = (e, t) => P("/api/agents/" + encodeURIComponent(e) + "/skills/fuse", {
	method: "POST",
	body: JSON.stringify({ skillIds: t })
}), Ye = (e) => P("/api/board", {
	method: "POST",
	body: JSON.stringify(e)
}), Xe = (e = 12) => P("/api/missions?limit=" + encodeURIComponent(e)), Ze = (e) => P("/api/missions/" + encodeURIComponent(e)), Qe = (e, t) => P("/api/missions/" + encodeURIComponent(e) + "/resume", {
	method: "POST",
	body: JSON.stringify(t ? { note: t } : {})
}), $e = (e) => P("/api/missions/" + encodeURIComponent(e) + "/battle"), et = (e, t, n) => P("/api/battles/" + encodeURIComponent(e) + "/" + t, {
	method: "POST",
	body: JSON.stringify(t === "veto" ? { reason: n || "Im Battle-Panel vetoiert" } : {})
}), tt = Object.freeze({
	queued: "wartet",
	waiting: "wartet auf Antwort",
	claimed: "beansprucht",
	running: "arbeitet",
	complete: "fertig",
	done: "fertig",
	blocked: "blockiert",
	failed: "gescheitert",
	cancelled: "abgebrochen"
});
function nt(e) {
	let t = String(e || "");
	return tt[t] || (t ? "unbekannt (" + t + ")" : "unbekannt");
}
function rt(e) {
	if (!e) return null;
	let t = new Date(e);
	return Number.isNaN(t.getTime()) ? null : t.toLocaleTimeString("de-DE", {
		hour: "2-digit",
		minute: "2-digit"
	});
}
// factory/web/neu/use-session.mjs
var it = "factory.ui.session";
function at() {
	try {
		return JSON.parse(localStorage.getItem(it) || "null");
	} catch {
		return null;
	}
}
function ot(e, t) {
	let [n, r] = (0, _.useState)(() => at());
	return (0, _.useEffect)(() => {
		if (!e || !n) return;
		let t = !0;
		return P("/api/sessions/" + encodeURIComponent(n)).catch((e) => {
			if (t && e.code === "not_found") {
				try {
					localStorage.removeItem(it);
				} catch {}
				r(null);
			}
		}), () => {
			t = !1;
		};
	}, [e, n]), (0, _.useEffect)(() => {
		if (!e || n) return;
		let i = !0;
		return Ve("Chat " + (/* @__PURE__ */ new Date()).toLocaleDateString("de-DE")).then((e) => {
			if (i && e?.id) {
				r(e.id);
				try {
					localStorage.setItem(it, JSON.stringify(e.id));
				} catch {}
			}
		}).catch((e) => {
			i && t?.(e);
		}), () => {
			i = !1;
		};
	}, [
		e,
		n,
		t
	]), n;
}
// factory/web/neu/chat-intent.mjs
var st = /^(abbrechen|abbrich|stopp|stop|cancel)$/i;
function ct(e, t = []) {
	let n = String(e || "").trim(), r = t.find((e) => String(e.state) === "waiting"), i = n.split(/\s+/).filter(Boolean);
	if (i.length && st.test(i[0])) {
		let e = i.slice(1), a = e.length === 1 ? t.find((t) => t.id === e[0] || String(t.id || "").endsWith(e[0])) : null;
		if (i.length === 1 || a) return {
			kind: "cancel",
			jobId: (a || t.find((e) => N(e.state) === "laeuft") || r)?.id || null,
			text: n
		};
	}
	return r && !/^(neu|neuer auftrag|auftrag:)/i.test(n) ? {
		kind: "reply",
		jobId: r.id,
		text: n
	} : {
		kind: "command",
		jobId: null,
		text: n
	};
}
// factory/web/neu/chat-model.mjs
var lt = (e, t = 160) => {
	let n = String(e ?? "").replace(/\s+/g, " ").trim();
	return n.length > t ? n.slice(0, t - 1) + "…" : n;
};
function ut(e) {
	return String(e || "").trim().length < 12;
}
function dt(e, t = "editor") {
	let n = String(e || "").toLowerCase(), r = [
		[/(test|prüf|pruef)/, "test-agent"],
		[/(recherch|such|finde)/, "code-searcher"],
		[/(review|gegenprüf|gegenpruef)/, "crosscheck"],
		[/(doku|text|schreib)/, "editor"],
		[/(plan|denk|überleg|ueberleg)/, "thinker"],
		[/(härt|haert|sicher)/, "harden"]
	].find(([e]) => e.test(n));
	return r ? r[1] : t;
}
function ft({ jobs: e = [], details: t = {}, impulses: n = [], escalations: r = [], userMessages: i = [] }) {
	let a = [];
	for (let e of i) a.push({
		key: "u-" + e.id,
		at: e.at,
		who: e.to ? "Du → " + M(e.to) : "Du",
		mine: !0,
		tone: "info",
		text: e.text,
		foot: e.to ? "Direkt an " + M(e.to) + " · gleicher Verlauf wie die Karte" : null
	});
	for (let n of e) {
		let e = M(n.role), r = lt(n.task, 150);
		a.push({
			key: "accept-" + n.id,
			at: n.createdAt,
			who: e,
			role: n.role,
			tone: "info",
			text: "Angenommen: " + r,
			foot: "Priorität " + (n.priority ?? 0)
		}), n.startedAt && a.push({
			key: "start-" + n.id,
			at: n.startedAt,
			who: e,
			role: n.role,
			tone: "run",
			text: "Arbeit gestartet."
		});
		let i = N(n.state);
		if (i === "wartet" && String(n.state) === "waiting" && a.push({
			key: "ask-" + n.id,
			at: n.finishedAt || n.createdAt,
			who: e,
			role: n.role,
			tone: "wait",
			text: "Wartet auf deine Antwort. Antworte im Chat, dann läuft es weiter."
		}), i === "fertig") {
			let r = t[n.id], i = r?.contract || null, o = i?.summary || r?.resultPreview || null, s = Array.isArray(i?.evidence) ? i.evidence.length : null;
			a.push({
				key: "done-" + n.id,
				at: n.finishedAt || n.createdAt,
				who: e,
				role: n.role,
				tone: "ok",
				text: o ? "Fertig: " + lt(o, 220) : "Fertig. Zusammenfassung liegt nicht vor.",
				foot: s === null ? "Belege: unbekannt" : "Belege: " + s + (i?.status ? " · Vertrag " + i.status : "")
			});
		}
		if (i === "blockiert" || i === "fehler") {
			let r = n.error || t[n.id]?.contractError || (n.exit === null || n.exit === void 0 ? null : "Exit " + n.exit);
			a.push({
				key: "bad-" + n.id,
				at: n.finishedAt || n.createdAt,
				who: e,
				role: n.role,
				tone: i === "blockiert" ? "wait" : "bad",
				text: (i === "blockiert" ? "Blockiert: " : "Gescheitert: ") + (r ? lt(r, 200) : "Grund nicht gemeldet."),
				foot: i === "blockiert" ? "Wartet auf eine Entscheidung." : "Kein Erfolg — nicht als fertig gezählt."
			});
		}
	}
	for (let e of n) a.push({
		key: "imp-" + e.id,
		at: e.createdAt,
		who: M(e.role),
		role: e.role,
		tone: "xp",
		text: lt(e.summary, 200),
		foot: "Fähigkeit · " + (e.domainLabel || e.domain || "Bereich unbekannt")
	});
	for (let e of r) a.push({
		key: "esc-" + e.id,
		at: e.createdAt || e.at,
		who: "Wache",
		tone: "wait",
		text: "Braucht eine Entscheidung: " + lt(e.cause || e.reason || "Grund nicht gemeldet.", 200)
	});
	return a.filter((e) => e.at || e.key.startsWith("u-")).sort((e, t) => String(e.at || "").localeCompare(String(t.at || ""))).slice(-80);
}
// factory/web/neu/motion.js
function pt() {
	let [e, t] = (0, _.useState)(!1);
	return (0, _.useEffect)(() => {
		let e = window.matchMedia("(prefers-reduced-motion: reduce)"), n = () => t(e.matches);
		return n(), e.addEventListener("change", n), () => e.removeEventListener("change", n);
	}, []), e;
}
function mt(e) {
	let [t, n] = (0, _.useState)(!1), r = (0, _.useRef)(!1);
	return (0, _.useEffect)(() => {
		if (!e || r.current || typeof requestAnimationFrame != "function") return;
		r.current = !0;
		let t = 0, i = performance.now(), a = 0, o = (e) => {
			t += 1, t >= 40 ? t / Math.max(1, e - i) * 1e3 < 45 && n(!0) : a = requestAnimationFrame(o);
		};
		return a = requestAnimationFrame(o), () => cancelAnimationFrame(a);
	}, [e]), t;
}
// factory/web/neu/sound.mjs
var ht = "factory.ui.sound", gt = Object.freeze({
	tap: {
		freq: 660,
		ms: 60,
		gain: .05
	},
	send: {
		freq: 520,
		ms: 90,
		gain: .06
	},
	start: {
		freq: 440,
		ms: 120,
		gain: .06
	},
	done: {
		freq: 784,
		ms: 180,
		gain: .07
	},
	blocked: {
		freq: 220,
		ms: 200,
		gain: .07
	},
	failed: {
		freq: 180,
		ms: 220,
		gain: .07
	},
	level: {
		freq: 880,
		ms: 260,
		gain: .08
	},
	vote: {
		freq: 587,
		ms: 110,
		gain: .06
	},
	approve: {
		freq: 659,
		ms: 160,
		gain: .07
	},
	veto: {
		freq: 196,
		ms: 240,
		gain: .08
	},
	fusion: {
		freq: 740,
		ms: 300,
		gain: .08
	},
	ping: {
		freq: 990,
		ms: 80,
		gain: .05
	}
}), _t = null, vt = !1;
function yt(e = null) {
	try {
		let t = (e || (typeof localStorage < "u" ? localStorage : null))?.getItem(ht);
		return t == null || t === "1";
	} catch {
		return !0;
	}
}
function bt() {
	return vt = !0, vt;
}
function xt(e, { enabled: t = yt(), reduced: n = !1 } = {}) {
	if (!t || !vt || n) return !1;
	let r = gt[e];
	if (!r || typeof window > "u") return !1;
	let i = window.AudioContext || window.webkitAudioContext;
	if (!i) return !1;
	try {
		_t ||= new i(), _t.state === "suspended" && _t.resume();
		let e = _t.createOscillator(), t = _t.createGain(), n = _t.currentTime;
		return e.type = "sine", e.frequency.value = r.freq, t.gain.setValueAtTime(r.gain, n), t.gain.exponentialRampToValueAtTime(1e-4, n + r.ms / 1e3), e.connect(t).connect(_t.destination), e.start(n), e.stop(n + r.ms / 1e3), !0;
	} catch {
		return !1;
	}
}
// factory/ui/scheduler-engine.js
var St = 512, Ct = 1024, wt = Object.freeze({
	motion: null,
	repeat: "once",
	pose: null,
	whenState: null,
	fx: null,
	bubble: !1
});
function Tt({ now: e = () => Date.now(), setTimer: t = (e, t) => setTimeout(e, t), clearTimer: n = (e) => clearTimeout(e), reduced: r = !1, lowPower: i = !1, classes: a = [], choreographies: o = {}, behaviour: s = {}, classFor: c = (e) => e, priorityFor: l = () => 0, undelivered: u = [] } = {}) {
	let d = new Set(a), f = new Set(u), p = /* @__PURE__ */ new Map(), m = /* @__PURE__ */ new Map(), h = /* @__PURE__ */ new Set(), g = /* @__PURE__ */ new Map(), _ = /* @__PURE__ */ new Map(), v = /* @__PURE__ */ new Set(), y = {
		reduced: !!r,
		lowPower: !!i
	}, b = 0, x = Object.freeze({
		version: 0,
		active: Object.freeze([])
	}), S = () => {
		b += 1;
		let e = [...p.values()].map((e) => Object.freeze({ ...e }));
		x = Object.freeze({
			version: b,
			active: Object.freeze(e)
		});
		for (let e of [...v]) try {
			e(x);
		} catch {}
	}, ee = (e) => {
		for (h.add(e); h.size > St;) h.delete(h.values().next().value);
	}, C = (e) => {
		_.has(e) && (n(_.get(e)), _.delete(e));
	}, w = (e, t, n) => p.get(e.eventId) === e && (p.delete(e.eventId), C(e.eventId), e.cancelledAt = n, e.cancelReason = t, e.endedAt = n, !0), te = (e, t) => p.get(e.eventId) === e && (p.delete(e.eventId), C(e.eventId), e.endedAt = t, !0), T = (t = e()) => {
		let n = !1;
		for (let e of [...p.values()]) e.repeat === "once" && (!Number.isFinite(e.durationMs) || e.durationMs <= 0 || t >= e.startedAt + e.durationMs && (n = te(e, e.startedAt + e.durationMs) || n));
		return n;
	}, E = (e, t) => {
		if (!d.has(e)) return null;
		let n = o[e];
		if (!Array.isArray(n) || !n.length) return null;
		let r = s[e] || wt, i = n[0], a = Number.isFinite(i?.durationMs) ? i.durationMs : null, c = r.repeat || "once", u = r.motion === null ? null : r.motion || e, f = l(e);
		if (t.reduced) {
			let t = u === "talk";
			return Object.freeze({
				class: e,
				priority: f,
				motion: "static",
				pose: r.pose || null,
				whenState: r.whenState || null,
				durationMs: t ? a : c === "while-state" ? null : 0,
				repeat: c,
				fx: null,
				particles: !1,
				bubble: !!r.bubble,
				reduced: !0
			});
		}
		let p = t.lowPower || !r.fx ? null : Object.freeze({ ...r.fx });
		return Object.freeze({
			class: e,
			priority: f,
			motion: u,
			pose: r.pose || null,
			whenState: r.whenState || null,
			durationMs: c === "while-state" ? null : a,
			repeat: c,
			fx: p,
			particles: !!p,
			bubble: !!r.bubble,
			reduced: !1
		});
	};
	function D(n, r = e()) {
		let i = Array.isArray(n) ? n : [n], a = [], o = !1;
		for (let n of i) {
			if (!n || typeof n != "object") continue;
			let i = n.class !== void 0 && n.class !== null ? d.has(n.class) ? n.class : null : c(n.kind), s = n.id !== void 0 && n.id !== null ? String(n.id) : "", l = n.target !== void 0 && n.target !== null ? String(n.target) : "";
			if (!s || !l || !i || !d.has(i) || f.has(i) || h.has(s)) continue;
			ee(s);
			let u = Number.isFinite(n.at) ? n.at : r;
			if (g.has(l) && u < g.get(l)) continue;
			let v = E(i, y);
			if (!v) continue;
			let b = [...p.values()].filter((e) => e.target === l);
			if (v.whenState) for (let e of b) {
				if (e.bubble || e.whenState === v.whenState && e.repeat === "while-state") continue;
				let t = e.whenState && e.whenState !== v.whenState ? "superseded" : "state_change";
				o = w(e, t, u) || o;
			}
			if (v.repeat === "while-state") {
				if ([...p.values()].some((e) => e.target === l && e.repeat === "while-state" && e.whenState === v.whenState)) continue;
			} else if (v.bubble) for (let e of b) e.bubble && e.priority <= v.priority && (o = w(e, "replaced", u) || o);
			else {
				let e = b.filter((e) => e.repeat === "once" && !e.bubble);
				if (e.find((e) => e.priority > v.priority)) continue;
				for (let t of e) o = w(t, "replaced", u) || o;
			}
			if (g.set(l, u), v.durationMs === 0 && v.repeat === "once") {
				o = !0, a.push(Object.freeze({
					eventId: s,
					class: i,
					target: l,
					instant: !0,
					startedAt: u,
					durationMs: 0
				}));
				continue;
			}
			let x = {
				eventId: s,
				class: i,
				target: l,
				role: n.role || null,
				jobId: n.jobId || null,
				text: n.text || "",
				skillKey: n.skillKey || null,
				motion: v.motion,
				pose: v.pose,
				whenState: v.whenState,
				startedAt: u,
				durationMs: v.durationMs,
				repeat: v.repeat,
				priority: v.priority,
				fx: v.fx,
				bubble: v.bubble,
				cancelledAt: null,
				cancelReason: null,
				endedAt: null
			};
			if (m.set(s, x), m.size > Ct) {
				for (let e of m.keys()) if (!p.has(e)) {
					m.delete(e);
					break;
				}
			}
			if (p.set(s, x), v.repeat === "once" && Number.isFinite(v.durationMs) && v.durationMs > 0) {
				let n = t(() => {
					p.get(s) === x && (te(x, x.startedAt + x.durationMs), S());
				}, Math.max(0, x.startedAt + x.durationMs - e()));
				_.set(s, n);
			}
			o = !0, a.push(Object.freeze({ ...x }));
		}
		return o && S(), a;
	}
	function O(t, n = e()) {
		let r = (e) => {
			if (t instanceof Map) return t.get(e);
			if (t && typeof t == "object") return t[e];
		}, i = !1;
		for (let e of [...p.values()]) {
			if (!e.whenState) continue;
			let t = r(e.target);
			t === void 0 ? i = w(e, "state_missing", n) || i : t !== e.whenState && (i = w(e, "state_changed", n) || i);
		}
		return i && S(), i;
	}
	function ne(t = {}) {
		let n = {
			reduced: t.reduced === void 0 ? y.reduced : !!t.reduced,
			lowPower: t.lowPower === void 0 ? y.lowPower : !!t.lowPower
		};
		if (n.reduced === y.reduced && n.lowPower === y.lowPower) return;
		let r = y.lowPower;
		y = n;
		let i = !1;
		if (y.reduced) for (let t of [...p.values()]) t.bubble ? t.motion !== "static" && (t.motion = "static", i = !0) : t.motion !== "static" && (i = w(t, "reduced_motion", e()) || i);
		if (y.lowPower && !r) for (let e of p.values()) e.fx && (e.fx = null, i = !0);
		i && S();
	}
	function re(t = e()) {
		return T(t) && S(), x.active;
	}
	function ie(t, n = e()) {
		let r = [...p.values()].filter((e) => e.target === t && e.motion !== "static");
		if (!r.length) return null;
		let i = r.filter((e) => e.repeat === "once"), a = i.length ? i : r;
		a.sort((e, t) => t.priority - e.priority || t.startedAt - e.startedAt);
		let o = a[0], s = o.repeat === "once" && Number.isFinite(o.durationMs) && o.durationMs > 0 ? Math.max(0, Math.min(1, (n - o.startedAt) / o.durationMs)) : null;
		return Object.freeze({
			eventId: o.eventId,
			class: o.class,
			target: o.target,
			motion: o.motion,
			pose: o.pose,
			priority: o.priority,
			startedAt: o.startedAt,
			durationMs: o.durationMs,
			repeat: o.repeat,
			fx: o.fx,
			progress: s
		});
	}
	function k(t, n = "manual", r = e()) {
		let i = p.get(String(t));
		return i ? (w(i, n, r), S(), !0) : !1;
	}
	function A(t, n = "manual", r = e()) {
		let i = !1;
		for (let e of [...p.values()]) e.target === t && (i = w(e, n, r) || i);
		return i && S(), i;
	}
	function ae(t = "cleared", n = e()) {
		let r = !1;
		for (let e of [...p.values()]) r = w(e, t, n) || r;
		return r && S(), r;
	}
	function j(e) {
		return typeof e == "function" ? (v.add(e), () => {
			v.delete(e);
		}) : () => {};
	}
	function oe() {
		for (let t of [...p.values()]) w(t, "disposed", e());
		for (let e of _.values()) n(e);
		_.clear(), p.clear(), v.clear(), b += 1, x = Object.freeze({
			version: b,
			active: Object.freeze([])
		});
	}
	return {
		get version() {
			return b;
		},
		get environment() {
			return { ...y };
		},
		getSnapshot: () => x,
		subscribe: j,
		ingest: D,
		reconcile: O,
		setEnvironment: ne,
		activeAt: re,
		visualFor: ie,
		getRecord: (e) => {
			let t = m.get(String(e));
			return t ? Object.freeze({ ...t }) : null;
		},
		cancel: k,
		cancelTarget: A,
		clear: ae,
		dispose: oe
	};
}
// factory/ui/scheduler.js
var Et = Object.freeze(["relation.confirmed"]), Dt = 1500, Ot = Object.freeze({
	laeuft: "work",
	wartet: "waiting",
	blockiert: "failed",
	fehler: "failed",
	fertig: "idle",
	idle: "idle",
	sonstig: "idle",
	abgebrochen: "idle"
}), kt = Object.freeze(/* @__PURE__ */ "job.accepted,job.delegated,message.delivered,message.seen,message.answered,job.completed,job.failed,job.assigned,job.started,job.waiting,job.blocked,agent.message.received,relation.confirmed,mission.stage,routing.fallback,release.gate,stage.timing,capability.resolved,capability.denied,handoff.prepared,validation,status.change,ambient.decor,progression.level_up,skill.activated,skill.learned,skill.upgraded,skill.fused".split(",")), At = Object.freeze({
	critical: 5,
	completed: 4,
	communication: 3,
	status: 2,
	ambient: 1
}), jt = Object.freeze({
	"job.accepted": [
		{
			type: "brief_flight",
			delayMs: 0,
			durationMs: 520,
			reducedDurationMs: 220,
			color: "var(--signal)"
		},
		{
			type: "counter_delta",
			delayMs: 140,
			durationMs: 420,
			reducedDurationMs: 200,
			color: "var(--signal)"
		},
		{
			type: "trace_highlight",
			delayMs: 220,
			durationMs: 700,
			reducedDurationMs: 320,
			color: "var(--signal)"
		}
	],
	"job.delegated": [
		{
			type: "brief_flight",
			delayMs: 0,
			durationMs: 560,
			reducedDurationMs: 240,
			color: "var(--accent-violet)"
		},
		{
			type: "agent_react",
			delayMs: 200,
			durationMs: 480,
			reducedDurationMs: 220,
			color: "var(--accent-violet)"
		},
		{
			type: "trace_highlight",
			delayMs: 300,
			durationMs: 650,
			reducedDurationMs: 300,
			color: "var(--accent-violet)"
		}
	],
	"message.delivered": [
		{
			type: "brief_flight",
			delayMs: 0,
			durationMs: 480,
			reducedDurationMs: 200,
			color: "var(--state-blocked)"
		},
		{
			type: "receipt_pip",
			delayMs: 180,
			durationMs: 520,
			reducedDurationMs: 260,
			color: "var(--state-blocked)"
		},
		{
			type: "counter_delta",
			delayMs: 280,
			durationMs: 420,
			reducedDurationMs: 200,
			color: "var(--state-blocked)"
		},
		{
			type: "agent_react",
			delayMs: 360,
			durationMs: 450,
			reducedDurationMs: 220,
			color: "var(--state-blocked)"
		},
		{
			type: "trace_highlight",
			delayMs: 420,
			durationMs: 650,
			reducedDurationMs: 300,
			color: "var(--state-blocked)"
		}
	],
	"message.seen": [
		{
			type: "receipt_pip",
			delayMs: 0,
			durationMs: 440,
			reducedDurationMs: 220,
			color: "var(--ink-primary)"
		},
		{
			type: "agent_react",
			delayMs: 150,
			durationMs: 380,
			reducedDurationMs: 200,
			color: "var(--ink-primary)"
		},
		{
			type: "trace_highlight",
			delayMs: 220,
			durationMs: 560,
			reducedDurationMs: 260,
			color: "var(--ink-primary)"
		}
	],
	"message.answered": [
		{
			type: "brief_flight",
			delayMs: 0,
			durationMs: 500,
			reducedDurationMs: 220,
			color: "var(--signal)"
		},
		{
			type: "receipt_pip",
			delayMs: 180,
			durationMs: 520,
			reducedDurationMs: 240,
			color: "var(--signal)"
		},
		{
			type: "counter_delta",
			delayMs: 260,
			durationMs: 420,
			reducedDurationMs: 200,
			color: "var(--signal)"
		},
		{
			type: "agent_react",
			delayMs: 340,
			durationMs: 460,
			reducedDurationMs: 220,
			color: "var(--signal)"
		},
		{
			type: "trace_highlight",
			delayMs: 420,
			durationMs: 700,
			reducedDurationMs: 320,
			color: "var(--signal)"
		}
	],
	"job.completed": [{
		type: "agent_react",
		delayMs: 0,
		durationMs: 620,
		reducedDurationMs: 260,
		color: "var(--signal)"
	}],
	"job.failed": [{
		type: "pulse",
		delayMs: 0,
		durationMs: 420,
		reducedDurationMs: 180,
		color: "var(--state-failed)"
	}],
	"job.assigned": [{
		type: "agent_react",
		delayMs: 0,
		durationMs: 480,
		reducedDurationMs: 200,
		color: "var(--signal)"
	}],
	"job.started": [{
		type: "pulse",
		delayMs: 0,
		durationMs: 600,
		reducedDurationMs: 240,
		color: "var(--signal)"
	}],
	"job.waiting": [{
		type: "pulse",
		delayMs: 0,
		durationMs: 600,
		reducedDurationMs: 240,
		color: "var(--state-waiting)"
	}],
	"job.blocked": [{
		type: "pulse",
		delayMs: 0,
		durationMs: 380,
		reducedDurationMs: 160,
		color: "var(--state-blocked)"
	}],
	"agent.message.received": [{
		type: "agent_react",
		delayMs: 0,
		durationMs: Dt,
		reducedDurationMs: Dt,
		color: "var(--ink-primary)"
	}],
	"relation.confirmed": [{
		type: "agent_react",
		delayMs: 0,
		durationMs: 500,
		reducedDurationMs: 200,
		color: "var(--accent-cyan)"
	}],
	"mission.stage": [
		{
			type: "pulse",
			delayMs: 0,
			durationMs: 560,
			reducedDurationMs: 260,
			color: "var(--state-done)"
		},
		{
			type: "counter_delta",
			delayMs: 180,
			durationMs: 420,
			reducedDurationMs: 200,
			color: "var(--state-done)"
		},
		{
			type: "trace_highlight",
			delayMs: 260,
			durationMs: 700,
			reducedDurationMs: 320,
			color: "var(--state-done)"
		}
	],
	"routing.fallback": [{
		type: "brief_flight",
		delayMs: 0,
		durationMs: 480,
		reducedDurationMs: 220,
		color: "var(--state-blocked)"
	}, {
		type: "trace_highlight",
		delayMs: 180,
		durationMs: 680,
		reducedDurationMs: 320,
		color: "var(--state-blocked)"
	}],
	"release.gate": [
		{
			type: "pulse",
			delayMs: 0,
			durationMs: 620,
			reducedDurationMs: 280,
			color: "var(--signal)"
		},
		{
			type: "agent_react",
			delayMs: 180,
			durationMs: 520,
			reducedDurationMs: 240,
			color: "var(--signal)"
		},
		{
			type: "trace_highlight",
			delayMs: 280,
			durationMs: 760,
			reducedDurationMs: 360,
			color: "var(--signal)"
		}
	],
	"progression.level_up": [
		{
			type: "agent_react",
			delayMs: 0,
			durationMs: 780,
			reducedDurationMs: 340,
			color: "var(--gold-xp)"
		},
		{
			type: "pulse",
			delayMs: 160,
			durationMs: 680,
			reducedDurationMs: 300,
			color: "var(--signal)"
		},
		{
			type: "trace_highlight",
			delayMs: 240,
			durationMs: 750,
			reducedDurationMs: 340,
			color: "var(--gold-xp)"
		}
	],
	"stage.timing": [{
		type: "pulse",
		delayMs: 0,
		durationMs: 360,
		reducedDurationMs: 160,
		color: "var(--state-done)"
	}, {
		type: "trace_highlight",
		delayMs: 90,
		durationMs: 520,
		reducedDurationMs: 220,
		color: "var(--state-done)"
	}],
	"capability.resolved": [{
		type: "counter_delta",
		delayMs: 0,
		durationMs: 300,
		reducedDurationMs: 140,
		color: "var(--signal)"
	}, {
		type: "trace_highlight",
		delayMs: 80,
		durationMs: 460,
		reducedDurationMs: 200,
		color: "var(--signal)"
	}],
	"capability.denied": [
		{
			type: "pulse",
			delayMs: 0,
			durationMs: 620,
			reducedDurationMs: 280,
			color: "var(--state-failed)"
		},
		{
			type: "agent_react",
			delayMs: 110,
			durationMs: 560,
			reducedDurationMs: 260,
			color: "var(--state-failed)"
		},
		{
			type: "trace_highlight",
			delayMs: 180,
			durationMs: 760,
			reducedDurationMs: 340,
			color: "var(--state-failed)"
		}
	],
	"handoff.prepared": [
		{
			type: "brief_flight",
			delayMs: 0,
			durationMs: 480,
			reducedDurationMs: 200,
			color: "var(--state-blocked)"
		},
		{
			type: "receipt_pip",
			delayMs: 150,
			durationMs: 420,
			reducedDurationMs: 200,
			color: "var(--state-blocked)"
		},
		{
			type: "trace_highlight",
			delayMs: 230,
			durationMs: 620,
			reducedDurationMs: 280,
			color: "var(--state-blocked)"
		}
	],
	validation: [{
		type: "pulse",
		delayMs: 0,
		durationMs: 420,
		reducedDurationMs: 190,
		color: "var(--signal)"
	}, {
		type: "trace_highlight",
		delayMs: 100,
		durationMs: 560,
		reducedDurationMs: 240,
		color: "var(--signal)"
	}],
	"status.change": [{
		type: "pulse",
		delayMs: 0,
		durationMs: 420,
		reducedDurationMs: 200,
		color: "var(--ink-primary)"
	}],
	"ambient.decor": [{
		type: "pulse",
		delayMs: 0,
		durationMs: 520,
		reducedDurationMs: 180,
		color: "var(--gold-xp)"
	}],
	"skill.activated": [{
		type: "pulse",
		delayMs: 0,
		durationMs: 480,
		reducedDurationMs: 220,
		color: "var(--accent-cyan)"
	}, {
		type: "agent_react",
		delayMs: 140,
		durationMs: 460,
		reducedDurationMs: 220,
		color: "var(--accent-cyan)"
	}],
	"skill.learned": [{
		type: "counter_delta",
		delayMs: 0,
		durationMs: 420,
		reducedDurationMs: 200,
		color: "var(--accent-cyan)"
	}, {
		type: "trace_highlight",
		delayMs: 120,
		durationMs: 600,
		reducedDurationMs: 280,
		color: "var(--accent-cyan)"
	}],
	"skill.upgraded": [{
		type: "agent_react",
		delayMs: 0,
		durationMs: 560,
		reducedDurationMs: 260,
		color: "var(--gold-xp)"
	}, {
		type: "pulse",
		delayMs: 160,
		durationMs: 520,
		reducedDurationMs: 240,
		color: "var(--gold-xp)"
	}],
	"skill.fused": [
		{
			type: "brief_flight",
			delayMs: 0,
			durationMs: 560,
			reducedDurationMs: 260,
			color: "var(--accent-violet)"
		},
		{
			type: "agent_react",
			delayMs: 180,
			durationMs: 580,
			reducedDurationMs: 260,
			color: "var(--accent-violet)"
		},
		{
			type: "trace_highlight",
			delayMs: 260,
			durationMs: 700,
			reducedDurationMs: 320,
			color: "var(--accent-violet)"
		}
	]
});
function Mt(e) {
	return e === "job.failed" || e === "job.blocked" || e === "capability.denied" ? At.critical : e === "job.completed" || e === "progression.level_up" || e === "skill.fused" ? At.completed : e.startsWith("message.") || e === "agent.message.received" || e === "job.accepted" || e === "job.delegated" || e === "job.assigned" || e === "job.started" || e === "job.waiting" ? At.communication : e === "ambient.decor" ? At.ambient : At.status;
}
var Nt = Object.freeze({
	start: "job.accepted",
	done: "job.completed",
	blocked: "job.blocked",
	failed: "job.failed",
	level: "progression.level_up",
	vote: "message.delivered",
	approve: "release.gate",
	veto: "capability.denied",
	fusion: "skill.fused",
	ping: "message.seen"
});
function Pt(e) {
	return typeof e == "string" && kt.includes(e) ? e : Nt[e] || "status.change";
}
var Ft = Object.freeze({
	"job.assigned": {
		motion: "assigned",
		repeat: "once",
		pose: null,
		whenState: null,
		fx: null,
		bubble: !1
	},
	"job.started": {
		motion: "work",
		repeat: "while-state",
		pose: "work",
		whenState: "laeuft",
		fx: null,
		bubble: !1
	},
	"job.waiting": {
		motion: "waiting",
		repeat: "while-state",
		pose: "waiting",
		whenState: "wartet",
		fx: null,
		bubble: !1
	},
	"job.blocked": {
		motion: "blocked",
		repeat: "once",
		pose: "failed",
		whenState: "blockiert",
		fx: null,
		bubble: !1
	},
	"job.completed": {
		motion: "done",
		repeat: "once",
		pose: "done",
		whenState: "fertig",
		fx: {
			kind: "sparks",
			color: "#6ef7c8"
		},
		bubble: !1
	},
	"job.failed": {
		motion: "failed",
		repeat: "once",
		pose: "failed",
		whenState: "fehler",
		fx: {
			kind: "sparks",
			color: "#ff6961"
		},
		bubble: !1
	},
	"agent.message.received": {
		motion: "talk",
		repeat: "once",
		pose: "talk",
		whenState: null,
		fx: null,
		bubble: !0
	},
	"skill.activated": {
		motion: "skill",
		repeat: "once",
		pose: null,
		whenState: null,
		fx: null,
		bubble: !1
	},
	"skill.learned": {
		motion: "learn",
		repeat: "once",
		pose: "done",
		whenState: null,
		fx: null,
		bubble: !1
	},
	"skill.upgraded": {
		motion: "upgrade",
		repeat: "once",
		pose: "done",
		whenState: null,
		fx: {
			kind: "neon",
			color: "#ffd166"
		},
		bubble: !1
	},
	"skill.fused": {
		motion: "fused",
		repeat: "once",
		pose: "done",
		whenState: null,
		fx: {
			kind: "sparks",
			color: "#c29bff"
		},
		bubble: !1
	},
	"progression.level_up": {
		motion: "level",
		repeat: "once",
		pose: "done",
		whenState: null,
		fx: {
			kind: "neon",
			color: "#ffd166"
		},
		bubble: !1
	},
	"relation.confirmed": {
		motion: null,
		repeat: "once",
		pose: null,
		whenState: null,
		fx: null,
		bubble: !1
	}
});
function It(e = {}) {
	return Tt({
		...e,
		classes: kt,
		choreographies: jt,
		behaviour: Ft,
		classFor: Pt,
		priorityFor: Mt,
		undelivered: Et
	});
}
var Lt = Object.freeze({
	bobHz: 2.4,
	bobPx: 4,
	arrivalPulse: 1.25,
	pulseDecayPerSec: 6,
	dashPxPerSec: 28,
	particleLifeDecayPerSec: 1.6
});
Object.freeze([
	"start",
	"done",
	"blocked",
	"failed",
	"level",
	"vote",
	"approve",
	"veto",
	"fusion",
	"ping"
]), Object.freeze({
	start: {
		symbol: "▶",
		word: "Arbeit gestartet"
	},
	done: {
		symbol: "✓",
		word: "Fertig mit Beleg"
	},
	blocked: {
		symbol: "!",
		word: "Blockiert"
	},
	failed: {
		symbol: "✕",
		word: "Gescheitert"
	},
	level: {
		symbol: "★",
		word: "Level-Aufstieg"
	},
	vote: {
		symbol: "◆",
		word: "Stimme abgegeben"
	},
	approve: {
		symbol: "✓",
		word: "Freigegeben"
	},
	veto: {
		symbol: "✕",
		word: "Veto"
	},
	fusion: {
		symbol: "✦",
		word: "Fusion"
	},
	ping: {
		symbol: "●",
		word: "Ping"
	}
});
var Rt = Object.freeze({
	queued: "job.assigned",
	claimed: "job.started",
	running: "job.started",
	waiting: "job.waiting",
	blocked: "job.blocked",
	complete: "job.completed",
	done: "job.completed",
	failed: "job.failed"
}), zt = Object.freeze({
	learned: "skill.learned",
	upgraded: "skill.upgraded",
	fused: "skill.fused"
}), Bt = Object.freeze([
	"done-",
	"bad-",
	"imp-"
]), Vt = "Fertig. Zusammenfassung liegt nicht vor.", Ht = 600, Ut = (e) => {
	for (; e.size > Ht;) e.delete(e.values().next().value);
};
function Wt() {
	return {
		jobs: null,
		progression: null,
		messages: null,
		level: null
	};
}
function Gt(e) {
	let t = String(e || "");
	return t === "running" || t === "claimed" ? "laeuft" : t === "queued" || t === "waiting" ? "wartet" : t === "blocked" ? "blockiert" : t === "complete" || t === "done" ? "fertig" : t === "failed" ? "fehler" : t === "cancelled" ? "abgebrochen" : "sonstig";
}
var Kt = Object.freeze({
	laeuft: 0,
	blockiert: 1,
	wartet: 2,
	fehler: 3,
	fertig: 4,
	abgebrochen: 5,
	sonstig: 6,
	idle: 7
});
function qt(e) {
	let t = /* @__PURE__ */ new Map(), n = Array.isArray(e?.jobs) ? e.jobs : [];
	for (let e of n) {
		let n = M(e.role || "unbekannt"), r = Gt(e.state), i = t.get(n);
		(i === void 0 || (Kt[r] ?? 6) < (Kt[i] ?? 7)) && t.set(n, r);
	}
	for (let n of e?.agents || []) {
		let e = M(n.role);
		t.has(e) || t.set(e, "idle");
	}
	return t;
}
var L = (e) => e.finishedAt || e.startedAt || e.createdAt || e.state || "", Jt = Object.freeze({
	"job.assigned": "start",
	"job.started": "start",
	"job.completed": "done",
	"job.blocked": "blocked",
	"job.failed": "failed",
	"agent.message.received": "ping",
	"skill.learned": "level",
	"skill.upgraded": "level",
	"skill.fused": "fusion",
	"progression.level_up": "level"
});
function Yt(e, t) {
	let n = e.role || "unbekannt";
	return Object.freeze({
		id: `job:${e.id}:${t}:${e.state}:${L(e)}`,
		class: t,
		kind: Jt[t] || null,
		target: M(n),
		role: n,
		jobId: e.id,
		state: String(e.state || "")
	});
}
function Xt(e, t) {
	e.progression = {
		impulses: new Set((t.recentImpulses || []).map((e) => String(e.id))),
		activations: new Set((t.recentActivations || []).map((e) => String(e.id)))
	};
}
function Zt(e, { skillKey: t = "", skillName: n = "", skillId: r = "" } = {}) {
	return `skill.fused:${e}:${t || n || r || ""}`;
}
function Qt(e, { jobs: t = null, progression: n = null, level: r = void 0 } = {}) {
	let i = [];
	if (Array.isArray(t)) {
		if (!e.jobs) e.jobs = new Map(t.map((e) => [e.id, String(e.state || "")]));
		else for (let n of t) {
			let t = String(n.state || ""), r = e.jobs.get(n.id);
			if (e.jobs.set(n.id, t), r === t) continue;
			let a = Rt[t];
			a && i.push(Yt(n, a));
		}
	}
	if (n && typeof n == "object") {
		if (!e.progression) Xt(e, n);
		else {
			for (let t of n.recentImpulses || []) {
				let n = String(t.id);
				if (e.progression.impulses.has(n)) continue;
				e.progression.impulses.add(n), Ut(e.progression.impulses);
				let r = zt[t.action];
				if (!r) continue;
				let a = t.role || "unbekannt", o = M(a), s = r === "skill.fused" ? Zt(o, {
					skillKey: t.skillKey,
					skillName: t.skillName
				}) : `impulse:${n}`;
				i.push(Object.freeze({
					id: s,
					class: r,
					kind: Jt[r] || null,
					target: o,
					role: a,
					text: String(t.summary || ""),
					skillKey: t.skillKey || null
				}));
			}
			for (let t of n.recentActivations || []) {
				let n = String(t.id);
				if (e.progression.activations.has(n)) continue;
				e.progression.activations.add(n), Ut(e.progression.activations);
				let r = t.role || "unbekannt";
				i.push(Object.freeze({
					id: `activation:${n}`,
					class: "skill.activated",
					kind: null,
					target: M(r),
					role: r,
					text: t.skillName ? t.skillName + " aktiviert" : "",
					skillKey: t.skillKey || null
				}));
			}
		}
	}
	if (r != null && Number.isFinite(Number(r))) {
		let t = Number(r);
		if (e.level === null || e.level === void 0) e.level = t;
		else {
			let n = e.level;
			e.level = t, t > n && i.push(Object.freeze({
				id: `level:${n}->${t}`,
				class: "progression.level_up",
				kind: "level",
				target: "Bühne",
				role: null,
				text: "Level " + t
			}));
		}
	}
	return i;
}
function $t(e, t = null) {
	let n = [];
	if (!Array.isArray(t)) return n;
	let r = t.filter((e) => !e || e.mine || !e.role || !e.text ? !1 : Bt.some((t) => String(e.key || "").startsWith(t)));
	if (!e.messages) return e.messages = new Set(r.filter((e) => String(e.text) !== Vt).map((e) => String(e.key))), n;
	for (let t of r) {
		let r = String(t.key);
		if (e.messages.has(r) || String(t.text) === Vt) continue;
		e.messages.add(r), Ut(e.messages);
		let i = t.role || "unbekannt";
		n.push(Object.freeze({
			id: `message:${r}`,
			class: "agent.message.received",
			kind: Jt["agent.message.received"],
			target: M(i),
			role: i,
			text: String(t.text || "")
		}));
	}
	return n;
}
function en(e, { role: t = null, text: n = "" } = {}) {
	if (!e || e.ok === !1) return null;
	let r = e.skill || null;
	if (!r) return null;
	let i = t || e.role || "unbekannt", a = M(i), o = String(n || e.summary || (r.name ? r.name + " fusioniert" : ""));
	if (!r.key && !r.name && !r.id) return null;
	let s = Zt(a, {
		skillKey: r.key,
		skillName: r.name,
		skillId: r.id
	});
	return Object.freeze({
		id: s,
		class: "skill.fused",
		kind: "fusion",
		target: a,
		role: i,
		text: o,
		skillKey: r.key || null
	});
}
// factory/web/neu/use-scheduler.js
function tn({ reduced: e = !1, lowPower: t = !1 } = {}) {
	let n = (0, _.useRef)(null);
	n.current ||= It();
	let r = n.current;
	return (0, _.useEffect)(() => {
		r.setEnvironment({
			reduced: e,
			lowPower: t
		});
	}, [
		r,
		e,
		t
	]), (0, _.useEffect)(() => () => r.dispose(), [r]), {
		scheduler: r,
		animations: (0, _.useSyncExternalStore)((e) => r.subscribe(e), () => r.getSnapshot(), () => r.getSnapshot()).active
	};
}
// factory/web/neu/settings.mjs
var nn = "factory.ui.settings", rn = Object.freeze({
	motion: "auto",
	sound: !0,
	haptik: !1
});
function an(e = null) {
	try {
		let t = (e || (typeof localStorage < "u" ? localStorage : null))?.getItem(nn);
		if (!t) return { ...rn };
		let n = JSON.parse(t);
		return {
			motion: [
				"auto",
				"reduced",
				"full"
			].includes(n.motion) ? n.motion : "auto",
			sound: n.sound !== !1,
			haptik: n.haptik === !0
		};
	} catch {
		return { ...rn };
	}
}
function on(e, t = null) {
	let n = {
		...rn,
		...e
	};
	try {
		(t || (typeof localStorage < "u" ? localStorage : null))?.setItem(nn, JSON.stringify(n));
	} catch {}
	return n;
}
function sn(e, t) {
	return e?.motion === "reduced" || e?.motion !== "full" && !!t;
}
function cn(e, t) {
	if (!t?.haptik || typeof navigator > "u" || !navigator.vibrate) return !1;
	let n = e === "blocked" || e === "veto" ? [
		40,
		30,
		40
	] : e === "done" || e === "level" ? [25] : [12];
	try {
		return navigator.vibrate(n);
	} catch {
		return !1;
	}
}
// factory/web/neu/use-stage-scheduler.js
function ln({ status: e = null, jobs: t = null, progression: n = null, messages: r = null, level: i = null, reduced: a = !1, lowPower: o = !1, settings: s = null }) {
	let { scheduler: c, animations: l } = tn({
		reduced: a,
		lowPower: o
	}), u = !!s?.sound, d = !!s?.haptik, f = (0, _.useRef)(null);
	return f.current ||= Wt(), (0, _.useEffect)(() => {
		let o = [...Qt(f.current, {
			jobs: t,
			progression: n,
			level: i
		}), ...$t(f.current, r)];
		if (o.length && c.ingest(o).length) for (let e of o) e.kind && xt(e.kind, {
			enabled: u,
			reduced: a
		}), cn(e.kind || e.class, { haptik: d });
		c.reconcile(qt(e));
	}, [
		c,
		t,
		n,
		i,
		r,
		e,
		a,
		u,
		d
	]), {
		scheduler: c,
		animations: l,
		pushFusion: (0, _.useCallback)((e) => {
			let t = en(e?.result, { role: e?.role });
			return !t || !c.ingest(t).length ? !1 : (xt(t.kind, {
				enabled: u,
				reduced: a
			}), cn(t.kind, { haptik: d }), !0);
		}, [
			c,
			a,
			u,
			d
		])
	};
}
// node_modules/react/cjs/react-jsx-runtime.production.js
var un = /* @__PURE__ */ o(((e) => {
	var t = Symbol.for("react.transitional.element"), n = Symbol.for("react.fragment");
	function r(e, n, r) {
		var i = null;
		if (r !== void 0 && (i = "" + r), n.key !== void 0 && (i = "" + n.key), "key" in n) for (var a in r = {}, n) a !== "key" && (r[a] = n[a]);
		else r = n;
		return n = r.ref, {
			$$typeof: t,
			type: e,
			key: i,
			ref: n === void 0 ? null : n,
			props: r
		};
	}
	e.Fragment = n, e.jsx = r, e.jsxs = r;
})), R = (/* @__PURE__ */ o(((e, t) => {
	t.exports = un();
})))(), dn = {
	info: "•",
	run: "▶",
	ok: "✓",
	bad: "✕",
	wait: "!",
	xp: "★"
}, fn = {
	run: "läuft",
	ok: "fertig",
	bad: "Fehler",
	wait: "wartet",
	xp: "Fähigkeit",
	info: "Notiz"
};
function pn({ row: e, onOpenAgent: t }) {
	let n = e.role ? j(e.role) : null;
	return /* @__PURE__ */ (0, R.jsxs)("li", {
		className: "n-msg tone-" + e.tone + (e.mine ? " is-mine" : ""),
		children: [n ? /* @__PURE__ */ (0, R.jsx)("button", {
			type: "button",
			className: "n-msg-avatar-btn",
			onClick: () => t?.(e.role),
			"aria-label": e.who + " öffnen, Charakter-Karte",
			children: /* @__PURE__ */ (0, R.jsx)("img", {
				className: "n-msg-avatar",
				src: n,
				alt: "",
				width: 36,
				height: 36,
				loading: "lazy",
				decoding: "async"
			})
		}) : /* @__PURE__ */ (0, R.jsx)("span", {
			className: "n-msg-avatar",
			"aria-hidden": "true"
		}), /* @__PURE__ */ (0, R.jsxs)("div", { children: [
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-msg-meta",
				children: [
					e.role ? /* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-msg-name",
						onClick: () => t?.(e.role),
						children: e.who
					}) : /* @__PURE__ */ (0, R.jsx)("b", { children: e.who }),
					e.tone === "info" ? null : /* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-tone n-tone-" + e.tone,
						children: [
							dn[e.tone] || "•",
							" ",
							fn[e.tone] || e.tone
						]
					}),
					/* @__PURE__ */ (0, R.jsx)("span", { children: rt(e.at) || "Zeit unbekannt" })
				]
			}),
			/* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-msg-text",
				children: e.text
			}),
			e.foot ? /* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-msg-foot",
				children: e.foot
			}) : null
		] })]
	});
}
function mn({ messages: e, onSend: t, onSwarm: n, onCancel: r, busy: i, notice: a, waitingJob: o, status: s, extra: c, prefill: l, onPrefillUsed: u, onOpenAgent: d }) {
	let [f, p] = (0, _.useState)(""), [m, h] = (0, _.useState)("alle"), [g, v] = (0, _.useState)(""), [y, b] = (0, _.useState)("alle"), [x, S] = (0, _.useState)(""), [ee, C] = (0, _.useState)(""), [w, te] = (0, _.useState)("single"), [T, E] = (0, _.useState)(!1), [D, O] = (0, _.useState)({
		collectors: 4,
		thinkers: 1,
		editors: 2,
		reviewers: 3
	}), [ne, re] = (0, _.useState)([]), [ie, k] = (0, _.useState)(null), A = (0, _.useRef)(null), ae = (0, _.useRef)(!0), j = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Map();
		for (let t of s?.agents || []) {
			let n = M(t.role);
			e.has(n) || e.set(n, t.role);
		}
		return [...e.entries()].map(([e, t]) => ({
			name: e,
			role: t
		}));
	}, [s]), oe = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), se = e.filter((e) => (m === "alle" || e.tone === m) && (!g || e.role === g) && (y !== "heute" || String(e.at || "").slice(0, 10) === oe));
	(0, _.useEffect)(() => {
		l && (p(l), u?.(), document.getElementById("n-task")?.focus());
	}, [l]), (0, _.useEffect)(() => {
		let e = A.current;
		if (!e || !ae.current) return;
		let t = () => {
			ae.current && (e.scrollTop = e.scrollHeight);
		};
		t();
		let n = requestAnimationFrame(t), r = setTimeout(t, 350);
		return () => {
			cancelAnimationFrame(n), clearTimeout(r);
		};
	}, [se.length]), (0, _.useEffect)(() => {
		let e = !0;
		return Pe().then((t) => {
			if (!e) return;
			k(t?.model || null);
			let n = (Array.isArray(t?.providers) ? t.providers : []).map((e) => ({
				id: e.id,
				name: e.name || e.id,
				models: (Array.isArray(e.models) ? e.models : []).filter((e) => e && e.enabled && e.pool && e.id).map((e) => e.id)
			})).filter((e) => e.models.length);
			re(n);
		}).catch(() => {
			e && re([]);
		}), () => {
			e = !1;
		};
	}, []);
	let ce = () => {
		let e = A.current;
		e && (ae.current = e.scrollHeight - e.scrollTop - e.clientHeight < 60);
	}, le = (e) => {
		e.preventDefault();
		let r = f.trim();
		if (r && !i) {
			if (p(""), w === "team") {
				let e = (e, t, n) => Math.max(t, Math.min(n, Number.isFinite(e) ? e : t));
				n({
					goal: r,
					orchestrator: T,
					collectors: e(D.collectors, 1, 12),
					thinkers: e(D.thinkers, 0, 2),
					editors: e(D.editors, 0, 6),
					reviewers: e(D.reviewers, 1, 8)
				});
			} else t(r, x || void 0, ee || void 0);
		}
	}, ue = (e) => {
		p(e);
	};
	return /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-card n-chat" + (w === "team" ? " is-team" : ""),
		"aria-label": "Chat mit der Factory",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Chat ", /* @__PURE__ */ (0, R.jsx)("small", { children: s?.runningJobs?.length === 1 ? "1 Auftrag läuft" : s?.runningJobs?.length ? s.runningJobs.length + " Aufträge laufen" : "Auftrag, Korrektur, Rückfrage" })] }),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-feed-filters",
				children: [
					/* @__PURE__ */ (0, R.jsx)("div", {
						className: "n-chips",
						role: "group",
						"aria-label": "Feed nach Ereignistyp filtern",
						children: [
							["alle", "Alle"],
							["run", "läuft"],
							["ok", "fertig"],
							["bad", "Fehler"],
							["xp", "Fähigkeit"],
							["info", "Notiz"]
						].map(([e, t]) => /* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost" + (m === e ? " is-on" : ""),
							"aria-pressed": m === e,
							onClick: () => h(e),
							children: t
						}, e))
					}),
					/* @__PURE__ */ (0, R.jsxs)("label", { children: ["Agent", /* @__PURE__ */ (0, R.jsxs)("select", {
						"aria-label": "Feed nach Agent filtern",
						value: g,
						onChange: (e) => v(e.target.value),
						children: [/* @__PURE__ */ (0, R.jsx)("option", {
							value: "",
							children: "Alle"
						}), j.map((e) => /* @__PURE__ */ (0, R.jsx)("option", {
							value: e.role,
							children: e.name
						}, e.role))]
					})] }),
					/* @__PURE__ */ (0, R.jsxs)("label", { children: ["Zeitraum", /* @__PURE__ */ (0, R.jsxs)("select", {
						"aria-label": "Feed nach Zeitraum filtern",
						value: y,
						onChange: (e) => b(e.target.value),
						children: [/* @__PURE__ */ (0, R.jsx)("option", {
							value: "alle",
							children: "Alle Zeit"
						}), /* @__PURE__ */ (0, R.jsx)("option", {
							value: "heute",
							children: "Heute"
						})]
					})] })
				]
			}),
			/* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-msgs",
				ref: A,
				onScroll: ce,
				"aria-live": "polite",
				children: se.length ? se.map((e) => /* @__PURE__ */ (0, R.jsx)(pn, {
					row: e,
					onOpenAgent: d
				}, e.key)) : /* @__PURE__ */ (0, R.jsx)("li", {
					className: "n-empty",
					children: e.length ? "Keine Nachricht passt zu den Filtern." : "Noch nichts gesagt. Schreib deinen Auftrag unten in normaler Sprache."
				})
			}),
			c,
			o ? /* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-chips",
				children: [
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost",
						onClick: () => ue("Ja, so umsetzen."),
						children: "Ja, so umsetzen"
					}),
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost",
						onClick: () => ue("Nein, bitte anders: "),
						children: "Nein, anders"
					}),
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost",
						onClick: () => r(o.id),
						children: "Auftrag abbrechen"
					})
				]
			}) : null,
			/* @__PURE__ */ (0, R.jsxs)("form", {
				className: "n-composer",
				onSubmit: le,
				children: [
					/* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-choice-row",
						children: [
							/* @__PURE__ */ (0, R.jsxs)("label", {
								className: "n-target-row",
								children: ["Agent", /* @__PURE__ */ (0, R.jsxs)("select", {
									id: "n-task-target",
									"aria-label": "Agentenauswahl für neuen Auftrag: Auto nutzt das Routing",
									value: x,
									onChange: (e) => S(e.target.value),
									children: [/* @__PURE__ */ (0, R.jsx)("option", {
										value: "",
										children: "Auto (Routing)"
									}), j.map((e) => /* @__PURE__ */ (0, R.jsx)("option", {
										value: e.role,
										children: e.name
									}, e.role))]
								})]
							}),
							/* @__PURE__ */ (0, R.jsxs)("label", {
								className: "n-target-row",
								children: ["Modell", /* @__PURE__ */ (0, R.jsxs)("select", {
									id: "n-task-model",
									"aria-label": "Modellwahl für neuen Auftrag: Auto nutzt das Routing, ein Pin fixiert das Modell",
									value: ee,
									onChange: (e) => C(e.target.value),
									children: [/* @__PURE__ */ (0, R.jsxs)("option", {
										value: "",
										children: ["Auto", ie ? " (aktiv: " + ie + ")" : ""]
									}), ne.map((e) => /* @__PURE__ */ (0, R.jsx)("optgroup", {
										label: e.name,
										children: e.models.map((e) => /* @__PURE__ */ (0, R.jsx)("option", {
											value: e,
											children: e
										}, e))
									}, e.id))]
								})]
							}),
							/* @__PURE__ */ (0, R.jsxs)("label", {
								className: "n-target-row",
								children: ["Art", /* @__PURE__ */ (0, R.jsxs)("select", {
									id: "n-task-mode",
									"aria-label": "Auftragsart: Einzelauftrag oder Team-Auftrag",
									value: w,
									onChange: (e) => te(e.target.value),
									children: [/* @__PURE__ */ (0, R.jsx)("option", {
										value: "single",
										children: "Einzelauftrag"
									}), /* @__PURE__ */ (0, R.jsx)("option", {
										value: "team",
										children: "Team-Auftrag"
									})]
								})]
							})
						]
					}),
					w === "team" ? /* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-swarm-fields",
						children: [/* @__PURE__ */ (0, R.jsxs)("label", { children: ["Modus", /* @__PURE__ */ (0, R.jsxs)("select", {
							id: "n-swarm-mode",
							"aria-label": "Team-Modus: flach parallel oder hierarchisch",
							value: T ? "hier" : "flat",
							onChange: (e) => E(e.target.value === "hier"),
							children: [/* @__PURE__ */ (0, R.jsx)("option", {
								value: "flat",
								children: "Parallel (flacher Swarm)"
							}), /* @__PURE__ */ (0, R.jsx)("option", {
								value: "hier",
								children: "Hierarchisch (Orchestrator)"
							})]
						})] }), T ? /* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-note",
							children: "Shinon zerlegt den Auftrag und delegiert in Abteilungen."
						}) : /* @__PURE__ */ (0, R.jsx)(R.Fragment, { children: [
							[
								"collectors",
								"Sammler",
								1,
								12,
								"n-swarm-collectors"
							],
							[
								"thinkers",
								"Denker",
								0,
								2,
								"n-swarm-thinkers"
							],
							[
								"editors",
								"Editoren",
								0,
								6,
								"n-swarm-editors"
							],
							[
								"reviewers",
								"Prüfer",
								1,
								8,
								"n-swarm-reviewers"
							]
						].map(([e, t, n, r, i]) => /* @__PURE__ */ (0, R.jsxs)("label", { children: [t, /* @__PURE__ */ (0, R.jsx)("input", {
							id: i,
							type: "number",
							min: n,
							max: r,
							value: D[e],
							onChange: (t) => O((n) => ({
								...n,
								[e]: Number(t.target.value)
							}))
						})] }, e)) })]
					}) : null,
					/* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-composer-row",
						children: [/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("label", {
							htmlFor: "n-task",
							children: "Dein Auftrag"
						}), /* @__PURE__ */ (0, R.jsx)("textarea", {
							id: "n-task",
							value: f,
							rows: 2,
							maxLength: 8e3,
							placeholder: "Was soll die Factory tun?",
							"aria-label": "Dein Auftrag",
							onChange: (e) => p(e.target.value)
						})] }), /* @__PURE__ */ (0, R.jsx)("button", {
							type: "submit",
							className: "n-primary n-send",
							disabled: !f.trim() || i,
							children: i ? "…" : "Senden"
						})]
					}),
					/* @__PURE__ */ (0, R.jsx)("p", {
						className: "n-hint",
						children: "Auto wählt die Rolle über das Routing; eine Auswahl schickt den Auftrag direkt an diese Figur. Im Team-Modus startet ein Swarm mit mehreren Rollen parallel oder hierarchisch. Ein Feld für alles: Auftrag, Antwort, Korrektur, Rückfrage."
					}),
					a ? /* @__PURE__ */ (0, R.jsx)("p", {
						className: "n-note n-note-" + (a.tone || "ok"),
						role: "status",
						children: a.text
					}) : null
				]
			})
		]
	});
}
// factory/web/neu/WorkspaceMenu.jsx
function hn(e) {
	try {
		localStorage.setItem("factory.ui.session", JSON.stringify(e));
	} catch {}
	window.location.reload();
}
function gn({ sessionId: e }) {
	let [t, n] = (0, _.useState)(!1), [r, i] = (0, _.useState)(null), [a, o] = (0, _.useState)(null), [s, c] = (0, _.useState)(""), [l, u] = (0, _.useState)(!1);
	(0, _.useEffect)(() => {
		let e = !0;
		return o(null), P("/api/sessions").then((t) => {
			e && i(Array.isArray(t?.sessions) ? t.sessions : []);
		}).catch((t) => {
			e && o(t.message);
		}), () => {
			e = !1;
		};
	}, [t]);
	let d = (r || []).find((t) => t.id === e)?.name || (e ? String(e).slice(-10) : "Workspace"), f = d.length > 22 ? d.slice(0, 22) + "…" : d;
	return /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsxs)("button", {
		type: "button",
		className: "n-tech-toggle n-ws-toggle" + (t ? " is-on" : ""),
		"aria-label": "Workspace wechseln",
		"aria-expanded": t,
		onClick: () => n((e) => !e),
		children: ["◈ ", f]
	}), t ? /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-ws-panel",
		role: "dialog",
		"aria-label": "Workspaces (Sitzungen)",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-ws-head",
				children: [/* @__PURE__ */ (0, R.jsx)("b", { children: "Workspaces" }), /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-ghost",
					onClick: () => n(!1),
					children: "Schließen"
				})]
			}),
			a ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: ["Sitzungen nicht lesbar: ", a]
			}) : null,
			r === null && !a ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-empty",
				children: "Lade Sitzungen …"
			}) : null,
			r && r.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-ws-list",
				children: r.map((t) => /* @__PURE__ */ (0, R.jsxs)("li", {
					className: t.id === e ? "is-current" : "",
					children: [/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("b", { children: t.name || t.id }), /* @__PURE__ */ (0, R.jsxs)("span", { children: [
						t.state === "active" ? "aktiv" : t.state || "unbekannt",
						" · ",
						t.jobs ?? "unbekannt",
						" Jobs · ",
						rt(t.createdAt) || "Zeit unbekannt",
						t.id === e ? " · hier geöffnet" : ""
					] })] }), t.id === e ? null : /* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost",
						disabled: l,
						onClick: () => hn(t.id),
						children: "Öffnen"
					})]
				}, t.id))
			}) : r ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-empty",
				children: "Keine Sitzungen gemeldet."
			}) : null,
			/* @__PURE__ */ (0, R.jsxs)("form", {
				className: "n-ws-create",
				onSubmit: async (e) => {
					e.preventDefault(), u(!0), o(null);
					try {
						let e = await Ve(s.trim() || "Workspace " + (/* @__PURE__ */ new Date()).toLocaleDateString("de-DE"));
						e?.id ? hn(e.id) : o("Antwort ohne Kennung");
					} catch (e) {
						o(e.message);
					} finally {
						u(!1);
					}
				},
				children: [
					/* @__PURE__ */ (0, R.jsx)("label", {
						htmlFor: "n-ws-name",
						children: "Neue Sitzung"
					}),
					/* @__PURE__ */ (0, R.jsx)("input", {
						id: "n-ws-name",
						value: s,
						onChange: (e) => c(e.target.value),
						placeholder: "Name (optional)",
						maxLength: 60
					}),
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "submit",
						className: "n-primary",
						disabled: l,
						children: l ? "Lege an …" : "Anlegen und öffnen"
					})
				]
			})
		]
	}) : null] });
}
// factory/web/neu/GachaMenu.jsx
function _n({ balance: e }) {
	let [t, n] = (0, _.useState)(!1), [r, i] = (0, _.useState)(null), [a, o] = (0, _.useState)(null), [s, c] = (0, _.useState)(!1), [l, u] = (0, _.useState)(null), d = (0, _.useRef)(crypto.randomUUID()), f = async () => {
		try {
			i(await P("/api/gacha")), o(null);
		} catch (e) {
			o(e.message);
		}
	};
	(0, _.useEffect)(() => {
		t && f();
	}, [t]);
	let p = async () => {
		c(!0), o(null);
		try {
			let e = await P("/api/gacha/pull", {
				method: "POST",
				body: JSON.stringify({ requestId: d.current })
			});
			u(e.pull || null), d.current = crypto.randomUUID(), await f();
		} catch (e) {
			o(e.message);
		} finally {
			c(!1);
		}
	}, m = r?.balance ?? e, h = r?.cost ?? null, g = !s && m != null && h !== null && m >= h;
	return /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsxs)("button", {
		type: "button",
		className: "n-coins-chip" + (t ? " is-on" : ""),
		title: "Agent Coins aus echten XP (4 XP = 1 Coin) — Panel mit Gacha-Zug öffnen",
		"aria-label": "Agent Coins und Gacha öffnen",
		"aria-expanded": t,
		onClick: () => n((e) => !e),
		children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e ?? "…" }), " Coins"]
	}), t ? /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-ws-panel n-gacha-panel",
		role: "dialog",
		"aria-label": "Gacha: Agenten ziehen",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-ws-head",
				children: [/* @__PURE__ */ (0, R.jsx)("b", { children: "Gacha" }), /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-ghost",
					onClick: () => n(!1),
					children: "Schließen"
				})]
			}),
			a ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: ["Gacha nicht lesbar: ", a]
			}) : null,
			!r && !a ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-empty",
				children: "Lade Kartenpool …"
			}) : null,
			r ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [
				/* @__PURE__ */ (0, R.jsxs)("p", {
					className: "n-gacha-balance",
					children: [
						"Stand ",
						/* @__PURE__ */ (0, R.jsx)("b", { children: r.balance }),
						" Coins · Zug kostet ",
						/* @__PURE__ */ (0, R.jsx)("b", { children: r.cost }),
						/* @__PURE__ */ (0, R.jsx)("small", { children: " Starterteam bleibt immer verfügbar — Ziehen ist optional." })
					]
				}),
				/* @__PURE__ */ (0, R.jsx)("p", {
					className: "n-card-note",
					children: "Zug deterministisch aus der Zug-ID: gleiche ID, gleiche Karte — Gewichte je Karte offen."
				}),
				/* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-primary",
					disabled: !g,
					onClick: p,
					children: s ? "Ziehe …" : "Karte ziehen (" + r.cost + " Coins)"
				}),
				m != null && h !== null && m < h ? /* @__PURE__ */ (0, R.jsxs)("p", {
					className: "n-card-note",
					children: [
						"Zu wenig Coins für einen Zug (Stand ",
						m,
						"). Coins entstehen aus XP abgeschlossener Arbeit."
					]
				}) : null,
				l ? /* @__PURE__ */ (0, R.jsxs)("div", {
					className: "n-gacha-result",
					role: "status",
					children: [/* @__PURE__ */ (0, R.jsx)("b", { children: l.cardName || "Karte" }), /* @__PURE__ */ (0, R.jsxs)("span", { children: [
						l.role,
						" · ",
						l.rarity,
						" · neu: ",
						String(l.agentId || "").slice(-10)
					] })]
				}) : null,
				/* @__PURE__ */ (0, R.jsxs)("p", { children: [
					/* @__PURE__ */ (0, R.jsx)("b", { children: "Kartenpool" }),
					" ",
					/* @__PURE__ */ (0, R.jsxs)("small", { children: [r.cards.length, " Karten"] })
				] }),
				/* @__PURE__ */ (0, R.jsx)("ul", {
					className: "n-ws-list n-gacha-pool",
					children: r.cards.map((e) => /* @__PURE__ */ (0, R.jsx)("li", { children: /* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e.name }), /* @__PURE__ */ (0, R.jsxs)("span", { children: [
						e.role,
						" · ",
						e.rarity,
						" · Gewicht ",
						e.weight
					] })] }) }, e.key))
				}),
				/* @__PURE__ */ (0, R.jsxs)("p", { children: [
					/* @__PURE__ */ (0, R.jsx)("b", { children: "Züge" }),
					" ",
					/* @__PURE__ */ (0, R.jsx)("small", { children: "zuletzt" })
				] }),
				r.pulls.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
					className: "n-ws-list",
					children: r.pulls.slice(0, 8).map((e) => /* @__PURE__ */ (0, R.jsx)("li", { children: /* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e.cardName }), /* @__PURE__ */ (0, R.jsxs)("span", { children: [
						e.role,
						" · ",
						e.rarity,
						" · ",
						rt(e.createdAt) || "",
						" · Agent ",
						String(e.agentId || "").slice(-10)
					] })] }) }, e.requestId))
				}) : /* @__PURE__ */ (0, R.jsx)("p", {
					className: "n-card-note",
					children: "Noch keine Züge. Rekrutierte Agenten erscheinen zusätzlich im Pool."
				})
			] }) : null
		]
	}) : null] });
}
// factory/web/neu/AppHeader.jsx
function vn({ runningCount: e, waitingCount: t, blocked: n, s: r, connection: i, swarm: a, missionStage: o, frictionWord: s, coins: c, view: l, onView: u, techOpen: d, onTechToggle: f, settingsOpen: p, onSettingsToggle: m, sessionId: h, recording: g, recordCount: _, onRecordToggle: v, onDownloadScript: y }) {
	let b = typeof a?.avgLevel == "number" ? a.avgLevel.toFixed(1) : a?.avgLevel, x = !h && Number.isFinite(Number(r?.queue)) ? Number(r.queue) : t;
	return /* @__PURE__ */ (0, R.jsxs)("header", {
		className: "n-head",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-brand",
				children: [/* @__PURE__ */ (0, R.jsx)("span", {
					className: "n-mark",
					children: "Werkstatt"
				}), /* @__PURE__ */ (0, R.jsxs)("span", {
					className: "n-live n-live-" + i,
					children: [/* @__PURE__ */ (0, R.jsx)("i", { "aria-hidden": "true" }), i === "live" ? "live" : i === "offline" ? "offline" : "prüft"]
				})]
			}),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-situation",
				"aria-label": "Lage",
				children: [
					/* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-sit-primary",
						children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e }), " in Arbeit"]
					}),
					/* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-sit-primary",
						children: [/* @__PURE__ */ (0, R.jsx)("b", { children: x }), " wartend"]
					}),
					/* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-sit-primary" + (n ? " is-bad" : ""),
						title: h ? "Blockiert in dieser Session" : "Blockiert global (alle Sessions, DB-Zaehhlung)",
						children: [/* @__PURE__ */ (0, R.jsx)("b", { children: n }), " blockiert"]
					}),
					a ? /* @__PURE__ */ (0, R.jsxs)("span", { children: [
						/* @__PURE__ */ (0, R.jsx)("b", { children: a.totalXp ?? "unbekannt" }),
						" XP · Level ",
						b ?? "unbekannt"
					] }) : null,
					o == null ? null : /* @__PURE__ */ (0, R.jsxs)("span", { children: [
						"Stufe ",
						/* @__PURE__ */ (0, R.jsx)("b", { children: o }),
						" von 7"
					] }),
					/* @__PURE__ */ (0, R.jsxs)("span", { children: ["Stimmung ", /* @__PURE__ */ (0, R.jsx)("b", { children: s })] }),
					r?.run ? /* @__PURE__ */ (0, R.jsxs)("span", {
						title: "Laufende Runtime-Sitzung: " + r.run,
						children: ["Run ", /* @__PURE__ */ (0, R.jsxs)("b", { children: ["…", String(r.run).slice(-6)] })]
					}) : null,
					/* @__PURE__ */ (0, R.jsx)(_n, { balance: c.data?.balance ?? null })
				]
			}),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-head-actions",
				children: [
					/* @__PURE__ */ (0, R.jsx)(gn, { sessionId: h }),
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-tech-toggle" + (p ? " is-on" : ""),
						"aria-label": "Einstellungen",
						"aria-expanded": p,
						onClick: m,
						children: "Einstellungen"
					}),
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-tech-toggle" + (d ? " is-on" : ""),
						"aria-label": "Technik",
						"aria-expanded": d,
						onClick: f,
						children: "Technik"
					}),
					g ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-tech-toggle is-on",
						"aria-pressed": g,
						"aria-label": `Aufnahme läuft, ${_} Schritte. Erneut klicken zum Stoppen.`,
						onClick: v,
						children: `● ${_}`
					}), /* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-tech-toggle",
						onClick: y,
						children: "Skript laden"
					})] }) : null
				]
			})
		]
	});
}
// factory/web/neu/stage-graph.mjs
var yn = -.55, bn = .55;
function xn(e) {
	let t = e ? Date.parse(e) : NaN;
	if (!Number.isFinite(t)) return null;
	let n = Math.max(0, Math.floor((Date.now() - t) / 1e3));
	return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}
var Sn = (e) => {
	let t = 0;
	for (let n of String(e)) t = t * 31 + n.charCodeAt(0) >>> 0;
	return t;
};
function Cn(e, t = {
	width: 720,
	height: 300
}) {
	let n = Array.isArray(e?.jobs) ? e.jobs : [], r = Array.isArray(e?.agents) ? e.agents : [], i = t.width, a = t.height, o = [], s = [], c = /* @__PURE__ */ new Set(), l = [], u = [], d = (e, t, n, r) => {
		let i = M(e);
		c.has(i) || (c.add(i), l.push({
			role: e,
			name: i,
			state: t,
			task: n,
			startedAt: r || null
		}));
	};
	for (let e of n) d(e.role || "unbekannt", N(e.state), String(e.task || ""), e.startedAt);
	for (let e of r) d(e.role, "idle", "");
	let f = {
		laeuft: 0,
		blockiert: 1,
		wartet: 2,
		fehler: 3,
		fertig: 4,
		sonstig: 5,
		idle: 5
	};
	l.sort((e, t) => (f[e.state] ?? 5) - (f[t.state] ?? 5));
	let p = l.slice(0, 8), m = Math.max(20, Math.min(34, Math.round(i * .032)));
	p.forEach((e, t) => {
		let n = t % 2, r = Math.floor(t / 2), s = Math.ceil(p.length / 2);
		o.push({
			id: "fig-" + e.name,
			kind: "figure",
			label: e.name,
			role: e.role,
			state: e.state,
			stateWord: wn[e.state] || "ruht",
			startedAt: e.startedAt || null,
			task: e.task,
			depth: n ? .35 : -.35,
			x: i * ((r + .75) / (s + .5)),
			y: a * (n ? .56 : .3),
			radius: n ? m : Math.round(m * .9)
		});
	});
	let h = n.slice(-5), g = new Map(o.filter((e) => e.kind === "figure").map((e) => [e.label, e.x])), _ = /* @__PURE__ */ new Map();
	h.forEach((e, t) => {
		let n = N(e.state), r = M(e.role || "unbekannt"), c = _.get(r) || 0;
		_.set(r, c + 1);
		let l = g.get(r), d = l === void 0 ? i * ((t + 1) / (h.length + 1)) : Math.min(i - 30, l + 96 + c * 26), f = "job-" + e.id;
		u.push(f), o.push({
			id: f,
			kind: "quest",
			label: String(e.task || "Auftrag ohne Text"),
			role: e.role,
			state: n,
			stateWord: wn[n] || n,
			depth: .1,
			x: d,
			y: a * .7,
			radius: 13
		}), s.push({
			id: f + "->fig-" + r,
			from: f,
			to: "fig-" + r,
			kind: "assignment",
			flow: +(n === "laeuft"),
			meaning: "Auftrag gehört zur Figur",
			fromLabel: String(e.task || e.id).slice(0, 40),
			toLabel: r
		}), e.parentId && s.push({
			id: "job-" + e.parentId + "->" + f,
			from: "job-" + e.parentId,
			to: f,
			kind: "delegation",
			flow: n === "laeuft" ? .8 : 0,
			meaning: "Delegation: Elternauftrag an Kindauftrag",
			fromLabel: "Auftrag " + e.parentId,
			toLabel: "Auftrag " + e.id
		});
	});
	let v = /* @__PURE__ */ new Map();
	for (let e of r) {
		let t = e.team || "ohne Team";
		v.set(t, (v.get(t) || 0) + 1);
	}
	let y = 0;
	for (let [e, t] of v) o.push({
		id: "guild-" + e,
		kind: "guild",
		label: e,
		count: t,
		state: "idle",
		stateWord: t + " Rollen",
		depth: .55,
		x: i * ((y + 1) / (v.size + 1)),
		y: a - 72,
		radius: 11
	}), y += 1;
	for (let e of o) e.phase = Sn(e.id) % 628 / 100;
	return {
		nodes: o,
		edges: s
	};
}
var wn = {
	laeuft: "arbeitet",
	wartet: "wartet",
	blockiert: "blockiert",
	fehler: "Fehler",
	fertig: "fertig",
	sonstig: "ruht",
	idle: "ruht"
};
function Tn(e, t) {
	for (let n of e) {
		if (n.dragging || n.pinned) continue;
		let e = (n.tx ?? n.x) - n.x, r = (n.ty ?? n.y) - n.y, i = Math.min(1, t * 10);
		n.vx = (n.vx || 0) + e * .16 * i * 6, n.vy = (n.vy || 0) + r * .16 * i * 6;
		let a = .78 ** (t * 60);
		n.vx *= a, n.vy *= a, n.x += n.vx * t, n.y += n.vy * t, Math.abs(e) < .05 && Math.abs(r) < .05 && (n.vx = 0, n.vy = 0);
	}
}
function En(e, t, { snap: n = !1 } = {}) {
	let r = new Map((t || []).map((e) => [e.id, e]));
	for (let t of e) {
		let e = r.get(t.id);
		if (e?.pinned) t.pinned = !0, t.tx = e.x, t.ty = e.y, t.x = e.x, t.y = e.y;
		else if (e) {
			let r = t.x, i = t.y;
			t.x = e.x, t.y = e.y, t.vx = n ? 0 : e.vx || 0, t.vy = n ? 0 : e.vy || 0, n && (t.x = r, t.y = i), t.tx = r, t.ty = i;
		} else t.tx = t.x, t.ty = t.y;
	}
	return e;
}
var Dn = (e, t) => e.depth - t.depth, On = (e) => .82 + (Math.max(yn, Math.min(bn, e)) - yn) / 1.1 * .36, kn = /* @__PURE__ */ new Set([
	"shinon",
	"vannon",
	"lhytaria",
	"lillith"
]), An = {
	laeuft: "work",
	wartet: "waiting",
	blockiert: "review",
	fehler: "failed",
	fertig: "done",
	idle: "idle",
	sonstig: "idle"
}, jn = {
	laeuft: "focused",
	wartet: "wary",
	blockiert: "concerned",
	fehler: "angry",
	fertig: "heroic",
	idle: "neutral",
	sonstig: "neutral"
}, Mn = /* @__PURE__ */ new Set([
	"shinon",
	"vannon",
	"lhytaria",
	"lillith"
]), Nn = Object.freeze({
	shinon: /* @__PURE__ */ new Set([
		"neutral",
		"focused",
		"wary",
		"concerned",
		"heroic",
		"skeptical"
	]),
	vannon: /* @__PURE__ */ new Set([
		"neutral",
		"focused",
		"wary",
		"concerned",
		"angry",
		"heroic",
		"skeptical"
	]),
	lhytaria: /* @__PURE__ */ new Set([
		"neutral",
		"focused",
		"wary",
		"concerned",
		"heroic",
		"skeptical"
	]),
	lillith: /* @__PURE__ */ new Set([
		"neutral",
		"focused",
		"wary",
		"angry",
		"amused",
		"heroic",
		"skeptical"
	])
});
function Pn(e, t = "idle") {
	let n = A(e);
	if (!Mn.has(n)) return j(e);
	let r = jn[t] || "neutral", i = Nn[n], a = i && i.has(r) ? r : "neutral";
	return "/ui/agent-" + n + "-" + a + ".png";
}
var Fn = () => {
	let e = /* @__PURE__ */ new Map();
	return { get(t, n = "idle") {
		let r = this.src(t, n);
		if (!r) return null;
		if (e.has(r)) return e.get(r);
		let i = new Image();
		return i.decoding = "async", i.src = r, e.set(r, i), i;
	} };
};
({ ...Fn() });
var In = {
	...Fn(),
	src: Pn,
	warm(e = []) {
		for (let t of e) this.get(t);
	}
}, Ln = (e) => kn.has(A(e)), Rn = /* @__PURE__ */ new Set(/* @__PURE__ */ "atomizer.basher.code-researcher.code-searcher.compress.department-manager.distill.export-mapper.file-picker.function-mapper.gate.harden.harvest.jenova.kontext.lhytaria.lillith.post-commit.preflight.publish.reason.red-team.runner.shinon.static-analyst.synthesize.team-lead.test-agent.thinker.vannon".split(".")), zn = {
	laeuft: "active",
	wartet: "waiting",
	blockiert: "review",
	fehler: "failed",
	fertig: "done",
	idle: "idle",
	sonstig: "idle"
}, Bn = (e) => {
	let t = A(e);
	return t === "jenova" || Rn.has(t);
};
function Vn(e, t = "idle") {
	let n = A(e);
	if (n === "jenova") return "/ui/state-jenova-" + (zn[t] || "idle") + "-cut.png";
	if (kn.has(n)) {
		let e = An[t] || "idle";
		return "/ui/state-" + n + "-" + e + "-cut.png";
	}
	return Rn.has(n) ? "/ui/agent-" + n + "-cut.png" : j(e);
}
({ ...Fn() });
// factory/web/neu/stage-backdrop.mjs
var Hn = {
	image: null,
	ready: !1
};
typeof Image < "u" && !Hn.image && (Hn.image = new Image(), Hn.image.decoding = "async", Hn.image.onload = () => {
	Hn.ready = !0;
}, Hn.image.src = "/ui/backdrop-desk-night.jpg");
function Un(e, t) {
	let n = document.createElement("canvas");
	n.width = Math.max(1, Math.round(e)), n.height = Math.max(1, Math.round(t));
	let r = n.getContext("2d"), i = r.createLinearGradient(0, 0, 0, t);
	if (i.addColorStop(0, "#2a1c12"), i.addColorStop(.55, "#1c120a"), i.addColorStop(1, "#0d0805"), r.fillStyle = i, r.fillRect(0, 0, e, t), Hn.ready) {
		let n = Hn.image, i = Math.max(e / n.width, t / n.height) * 1.12, a = n.width * i, o = n.height * i;
		r.save(), r.globalAlpha = .66, r.drawImage(n, (e - a) / 2, (t - o) / 2 - 10, a, o), r.restore();
		let s = r.createRadialGradient(e * .52, t * .4, 10, e * .52, t * .4, t * .75);
		s.addColorStop(0, "rgba(255, 174, 130, 0.16)"), s.addColorStop(.5, "rgba(220, 255, 74, 0.04)"), s.addColorStop(1, "rgba(13, 8, 5, 0.55)"), r.fillStyle = s, r.fillRect(0, 0, e, t);
	}
	let a = r.createLinearGradient(0, t * .58, 0, t);
	return a.addColorStop(0, "rgba(194, 155, 255, 0.05)"), a.addColorStop(.7, "rgba(35, 23, 16, 0.7)"), a.addColorStop(1, "rgba(13, 8, 5, 0.95)"), r.fillStyle = a, r.fillRect(0, t * .58, e, t * .42), {
		canvas: n,
		width: e,
		height: t,
		hasImage: Hn.ready
	};
}
function Wn(e, t, n, r, i) {
	let a = t.backdrop && Hn.ready && !t.backdrop.hasImage;
	if ((!t.backdrop || a || t.backdrop.width !== n || t.backdrop.height !== r) && (t.backdrop = Un(n, r)), e.save(), e.setTransform(1, 0, 0, 1, 0, 0), e.clearRect(0, 0, e.canvas.width, e.canvas.height), e.restore(), e.drawImage(t.backdrop.canvas, 0, 0, n, r), t.storm) {
		let i = e.createLinearGradient(0, 0, 0, r);
		i.addColorStop(0, "rgba(16,22,38,.5)"), i.addColorStop(1, "rgba(10,14,24,.35)"), e.fillStyle = i, e.fillRect(0, 0, n, r), e.strokeStyle = "rgba(180,200,230,.28)", e.lineWidth = 1, e.beginPath();
		let a = t.time || 0;
		for (let t = 0; t < 28; t += 1) {
			let i = t * 97 % Math.max(1, n), o = (t * 61 % Math.max(1, r) + a * 140 + t * 13) % Math.max(1, r);
			e.moveTo(i, o), e.lineTo(i - 3, o + 12);
		}
		e.stroke();
	}
}
// factory/web/neu/assets.js
var Gn = /* @__PURE__ */ new Map(), Kn = /* @__PURE__ */ new Set();
function qn(e) {
	if (typeof Image > "u" || Kn.has(e)) return null;
	if (Gn.has(e)) return Gn.get(e);
	let t = new Image();
	return t.decoding = "async", t.onerror = () => {
		Kn.add(e);
	}, t.src = e, Gn.set(e, t), t;
}
function Jn(e, t) {
	if (t && A(e) === "jenova") {
		let e = "/ui/state-jenova-" + (t === "work" ? "active" : t) + "-cut.png";
		return {
			src: e,
			image: qn(e)
		};
	}
	let n = ue(e);
	if (!n || !t) return null;
	let r = `/ui/state-${n.id}-${t}-cut.png`;
	return {
		src: r,
		image: qn(r)
	};
}
function Yn(e) {
	let t = e === "neon" ? "neon-bloom" : e === "sparks" ? "sparks" : null;
	if (!t) return null;
	let n = `/ui/fx-${t}.png`;
	return {
		src: n,
		image: qn(n)
	};
}
function Xn(e) {
	return !!(e && e.complete && e.naturalWidth > 0);
}
// factory/web/neu/stage-draw.mjs
var Zn = Object.freeze({
	laeuft: "#dcff4a",
	wartet: "#b4a593",
	blockiert: "#ffbe55",
	fehler: "#ff6961",
	fertig: "#6ef7c8",
	idle: "#968776"
});
function Qn(e, t) {
	return t && t.pose && t.motion !== "static" && (t.repeat === "while-state" || t.progress !== null && t.progress < 1) ? t.pose : Ot[e.state] || null;
}
function $n(e, t, n, r = !1) {
	let i = new Map(t.graph.nodes.map((e) => [e.id, e]));
	for (let a of t.graph.edges) {
		let o = i.get(a.from), s = i.get(a.to);
		if (!o || !s) continue;
		let c = t.selectedEdge === (a.id || a.from + a.to), l = s.role ? oe(s.role) : "rgba(220,255,74,0.55)";
		e.strokeStyle = c ? "rgba(246,240,231,0.85)" : a.flow ? l : "rgba(200,180,160,0.55)", e.lineWidth = c ? 3 : a.flow ? 2 : 1.6;
		let u = a.kind === "delegation";
		u && e.setLineDash(a.flow && !r ? [6, 5] : [2, 5]), e.beginPath(), e.moveTo(o.x, o.y);
		let d = (o.x + s.x) / 2, f = (o.y + s.y) / 2 - 18;
		if (e.quadraticCurveTo(d, f, s.x, s.y), a.flow && !r && (u || e.setLineDash([6, 6]), e.lineDashOffset = -(t.time || 0) * Lt.dashPxPerSec), e.stroke(), e.setLineDash([]), e.lineDashOffset = 0, a.flow) {
			for (let t = 0; t < 2; t += 1) {
				let r = (n * 1.4 + t * .5) % 1, i = (1 - r) * (1 - r) * o.x + 2 * (1 - r) * r * d + r * r * s.x, a = (1 - r) * (1 - r) * o.y + 2 * (1 - r) * r * f + r * r * s.y;
				e.fillStyle = l, e.beginPath(), e.arc(i, a, 2.6, 0, Math.PI * 2), e.fill();
			}
			let t = Math.atan2(s.y - f, s.x - d), r = (s.radius || 16) * On(s.depth) + 3, i = s.x - Math.cos(t) * r, a = s.y - Math.sin(t) * r;
			e.strokeStyle = l, e.lineWidth = 2, e.beginPath(), e.moveTo(i - Math.cos(t - .45) * 9, a - Math.sin(t - .45) * 9), e.lineTo(i, a), e.lineTo(i - Math.cos(t + .45) * 9, a - Math.sin(t + .45) * 9), e.stroke();
		}
	}
}
function er(e, t, n, r, i, a, o, s, c, l, u) {
	let d = t.role ? oe(t.role) : r, f = c && !o ? 1 + Math.sin(s * 4) * .06 : 1, p = l && l.repeat === "once" && l.progress !== null && l.progress < 1 ? l : null, m = p ? p.progress : null, h = 1, g = 0, _ = 0, v = null;
	p && ([
		"done",
		"learn",
		"upgrade",
		"fused",
		"level"
	].includes(p.motion) ? (h = 1 + Math.sin(Math.PI * m) * .14, _ = (1 - m) * .85, v = p.fx?.color || Zn.fertig) : p.motion === "failed" ? (o || (g = Math.sin(m * Math.PI * 6) * 3 * (1 - m)), _ = (1 - m) * .85, v = Zn.fehler) : [
		"blocked",
		"assigned",
		"skill",
		"relation"
	].includes(p.motion) && (_ = (1 - m) * .7, v = Zn[p.motion === "blocked" ? "blockiert" : "laeuft"]));
	let y = n * h * f * (t.pulseScale || 1), b = t.x + g, x = e.createRadialGradient(b, t.y, y * .4, b, t.y, y * 1.5);
	if (x.addColorStop(0, d + "55"), x.addColorStop(1, "rgba(0,0,0,0)"), e.fillStyle = x, e.beginPath(), e.arc(b, t.y, y * 1.5, 0, Math.PI * 2), e.fill(), e.beginPath(), e.arc(b, t.y, y * (1 + i * .5), 0, Math.PI * 2), e.fillStyle = "rgba(35,23,16,0.95)", e.fill(), e.lineWidth = a === t.id || c ? 3 : 2, e.strokeStyle = c ? "#f6f0e7" : d, e.stroke(), t.kind === "figure") {
		let n = Qn(t, l), r = n ? Jn(t.role, n) : null, i = In.get(t.role, t.state), a = r && Xn(r.image) ? r.image : i;
		a && a.complete && a.naturalWidth > 0 && (e.save(), e.beginPath(), e.arc(b, t.y, y - 3, 0, Math.PI * 2), e.clip(), e.drawImage(a, b - y + 3, t.y - y + 3, (y - 3) * 2, (y - 3) * 2), e.restore());
	}
	if (t.kind === "quest") {
		let n = {
			laeuft: "⚙",
			wartet: "⏳",
			blockiert: "!",
			fehler: "✕",
			fertig: "✓"
		}[t.state] || "·";
		e.fillStyle = "#f6f0e7", e.font = "700 11px \"JetBrains Mono\", monospace", e.textAlign = "center", e.textBaseline = "middle", e.fillText(n, b, t.y + 1), e.textBaseline = "alphabetic";
	}
	t.state !== "laeuft" && !c || o || u || (e.globalAlpha = .35 + Math.sin(s * 3) * .2, e.beginPath(), e.arc(b, t.y, y + 4 + i * 6, 0, Math.PI * 2), e.strokeStyle = r, e.lineWidth = 2, e.stroke(), e.globalAlpha = 1), _ > 0 && v && (e.save(), e.globalAlpha = _, e.beginPath(), e.arc(b, t.y, y + 8, 0, Math.PI * 2), e.strokeStyle = v, e.lineWidth = 3, e.stroke(), e.restore());
}
function tr(e, t, n, r, i, a = !1) {
	let o = [...t.graph.nodes].reverse().find((e) => e.kind === "quest")?.id;
	for (let s of [...t.graph.nodes].sort(Dn)) {
		let c = On(s.depth), l = (s.radius || 16) * c, u = Zn[s.state] || Zn.idle, d = s.state === "laeuft" || s.state === "wartet" || s.state === "blockiert", f = t.visuals?.get(s.id) || null, p = !i && !a, m = p && d ? Math.sin(t.time * .9 + (s.phase || 0)) * .05 + .05 : 0, h = t.speakingId === s.id;
		n < 1 && !i && (e.globalAlpha = .28 * (1 - n), e.beginPath(), e.arc(s.x, s.y, l + n * 26, 0, Math.PI * 2), e.strokeStyle = u, e.lineWidth = 1.2, e.stroke(), e.globalAlpha = 1), e.save(), e.globalAlpha = .22 + c * .5, e.fillStyle = "rgba(13,8,5,0.55)", e.beginPath(), e.ellipse(s.x, s.y + l * .9, l * 1.25, l * .36, 0, 0, Math.PI * 2), e.fill(), e.globalAlpha = 1;
		let g = p && d ? Math.sin(t.time * Lt.bobHz + (s.phase || 0)) * Lt.bobPx * c : 0;
		e.save(), e.translate(0, g), er(e, s, l, u, m, r, i, t.time, h, f, a), e.font = "11px \"JetBrains Mono\", monospace", e.fillStyle = s.kind === "guild" ? "rgba(216,203,184,0.9)" : "rgba(246,240,231,0.95)", e.textAlign = "center";
		let _ = s.kind === "figure" ? s.y + l + 15 : s.y - l - 8, v = s.kind === "guild" ? s.label + " · " + s.count : s.kind === "quest" ? r === s.id ? String(s.label || "").slice(0, 28) : s.state === "laeuft" ? `${String(s.label || "").slice(0, 18)}${String(s.label || "").length > 18 ? "…" : ""}` : s.id === o ? `${String(s.label || "").slice(0, 14)}${String(s.label || "").length > 14 ? "…" : ""}` : "" : String(s.label || "").slice(0, 14) + (s.state === "laeuft" && xn(s.startedAt) ? " · " + xn(s.startedAt) : "");
		if (v) {
			let n = e.measureText(v).width / 2;
			if (!t.graph.nodes.some((e) => e === s || e.kind !== "figure" ? !1 : Math.abs(e.x - s.x) < n + 18 && Math.abs(e.y - s.y) < l + 22)) {
				if (s.kind === "figure" || s.kind === "quest" && (s.state === "laeuft" || s.id === o)) {
					let t = n * 2 + 16;
					e.beginPath(), e.roundRect(s.x - t / 2, _ - 11, t, 18, 9), e.fillStyle = "rgba(22,14,9,0.92)", e.fill(), e.strokeStyle = s.role ? oe(s.role) : u, e.lineWidth = 1, e.stroke(), e.fillStyle = "rgba(246,240,231,0.95)";
				}
				e.fillText(v, s.x, _ + 1);
			}
		}
		e.restore(), e.restore();
	}
}
function nr(e, t) {
	let n = new Map(t.graph.nodes.map((e) => [e.id, e]));
	for (let r of t.packets || []) {
		let t = n.get(r.fromId), i = n.get(r.toId);
		if (!t || !i) continue;
		let a = Math.max(0, Math.min(1, r.progress)), o = (t.x + i.x) / 2, s = (t.y + i.y) / 2 - 18, c = (1 - a) * (1 - a) * t.x + 2 * (1 - a) * a * o + a * a * i.x, l = (1 - a) * (1 - a) * t.y + 2 * (1 - a) * a * s + a * a * i.y;
		e.save(), e.fillStyle = r.color, e.shadowColor = r.color, e.shadowBlur = 12, e.beginPath(), e.arc(c, l, 5.5, 0, Math.PI * 2), e.fill(), e.shadowBlur = 0, e.font = "600 8px \"JetBrains Mono\", monospace";
		let u = String(r.label || "").slice(0, 14), d = e.measureText(u).width + 12;
		e.fillStyle = "rgba(22,14,9,0.92)", e.beginPath(), e.roundRect(c - d / 2, l - 24, d, 14, 4), e.fill(), e.fillStyle = "#f6f0e7", e.textAlign = "center", e.fillText(u, c, l - 14), e.restore();
	}
}
function rr(e, t, n, r, i) {
	for (let n of t.particles) n.x += n.vx * i, n.y += n.vy * i, n.life -= i * Lt.particleLifeDecayPerSec, e.globalAlpha = Math.max(0, n.life), e.fillStyle = n.color, e.beginPath(), e.arc(n.x + t.pointer.x * -.02, n.y, 2.5, 0, Math.PI * 2), e.fill();
	t.particles = t.particles.filter((e) => e.life > 0), e.globalAlpha = 1;
	let a = e.createRadialGradient(n / 2, r * .45, r * .2, n / 2, r * .5, r * .85);
	a.addColorStop(0, "rgba(13,8,5,0)"), a.addColorStop(1, "rgba(13,8,5,0.55)"), e.fillStyle = a, e.fillRect(0, 0, n, r);
}
// factory/web/neu/stage-runtime.mjs
var ir = 64, ar = "#dcff4a";
function or(e, t, { width: n, height: r, reduced: i = !1, lowPower: a = !1 } = {}) {
	let o = e?.getSnapshot?.();
	if (!o || o.version === t.anim?.version) return !1;
	t.anim = {
		version: o.version,
		list: o.active
	};
	let s = !1;
	t.spawns ||= /* @__PURE__ */ new Set(), t.packets ||= [], t.particles ||= [];
	for (let e of o.active) {
		if (t.spawns.has(e.eventId)) continue;
		t.spawns.add(e.eventId), t.spawns.size > ir && t.spawns.delete(t.spawns.values().next().value), s = !0;
		let o = t.graph.nodes.find((t) => t.kind === "figure" && t.label === e.target), c = e.jobId ? t.graph.nodes.find((t) => t.id === "job-" + e.jobId) : null, l = e.fx?.color || (e.motion === "failed" ? "#ff6961" : e.class === "job.blocked" ? "#ffbe55" : ar);
		if (e.fx && !i && !a) {
			let e = o ? o.x : n / 2, i = o ? o.y : r * .55;
			for (let n = 0; n < 14; n += 1) t.particles.push({
				x: e + (Math.random() - .5) * 60,
				y: i + (Math.random() - .5) * 30,
				vx: (Math.random() - .5) * 60,
				vy: -40 - Math.random() * 60,
				life: 1,
				color: l
			});
		}
		let u = e.motion;
		if (c && o && !i && [
			"done",
			"failed",
			"assigned",
			"work"
		].includes(u)) {
			let n = u === "done" ? "FERTIG" : u === "failed" ? "FEHLER" : "ARBEIT";
			t.packets.push({
				fromId: c.id,
				toId: o.id,
				label: n,
				color: l,
				progress: 0,
				speed: .9,
				eventId: e.eventId
			});
		}
	}
	return s;
}
function sr(e, t, n) {
	let r = /* @__PURE__ */ new Map();
	if (!e?.visualFor) return r;
	for (let i of t.nodes) {
		if (i.kind !== "figure") continue;
		let t = e.visualFor(i.label, n);
		t && r.set(i.id, t);
	}
	return r;
}
// factory/web/neu/StageCanvas.jsx
function cr({ status: e, scheduler: t, reduced: n, lowPower: r, selectedId: i, selectedEdgeId: a, onSelect: o, onSelectEdge: s, onStats: c }) {
	let l = (0, _.useRef)(null), u = (0, _.useRef)({
		graph: {
			nodes: [],
			edges: []
		},
		previous: [],
		camera: {
			x: 0,
			y: 0,
			zoom: 1,
			vx: 0,
			vy: 0,
			targetZoom: 1,
			targetX: 0,
			targetY: 0
		},
		selectedEdge: null,
		speakingId: null,
		packets: [],
		pointer: {
			x: 0,
			y: 0,
			active: !1
		},
		drag: null,
		particles: [],
		spawns: /* @__PURE__ */ new Set(),
		anim: {
			version: -1,
			list: []
		},
		visuals: /* @__PURE__ */ new Map(),
		tickAt: 0,
		size: {
			width: 960,
			height: 520
		},
		time: 0
	}), d = (0, _.useRef)(i);
	d.current = i;
	let f = (0, _.useRef)(a);
	f.current = a;
	let p = (0, _.useRef)(o);
	p.current = o;
	let m = (0, _.useRef)(s);
	m.current = s;
	let h = (0, _.useRef)(c);
	h.current = c;
	let g = (0, _.useRef)(n);
	return g.current = n, (0, _.useEffect)(() => {
		let t = u.current, r = { ...t.size };
		typeof window < "u" && t.size.width < 720 && (r.height = Math.max(260, t.size.height - Math.min(window.innerHeight * .42, 380))), t.size.width >= 720 && (r.width = Math.max(320, t.size.width - Math.min(400, t.size.width - 22) - 24));
		let i = Cn(e, r);
		En(i.nodes, t.previous, { snap: !!n }), u.current.graph = i, u.current.previous = i.nodes, u.current.storm = (e?.jobs || []).some((e) => N(e.state) === "blockiert");
		for (let e of i.nodes) e.kind === "figure" && In.get(e.role, e.state);
	}, [e, n]), (0, _.useEffect)(() => {
		let e = l.current;
		if (!e) return;
		let i = e.getContext("2d", { alpha: !0 }), a = u.current, o = () => r ? 1.5 : 2, s = 0, c = performance.now(), _ = !0, v = !0, y = 0, b = 0, x = () => {
			let t = e.getBoundingClientRect(), n = Math.min(window.devicePixelRatio || 1, o());
			a.size = {
				width: Math.max(1, t.width),
				height: Math.max(1, t.height)
			}, e.width = Math.round(a.size.width * n), e.height = Math.round(a.size.height * n), i.setTransform(n, 0, 0, n, 0, 0);
		};
		x();
		let S = new ResizeObserver(x);
		S.observe(e);
		let ee = () => {
			_ = !document.hidden;
		};
		document.addEventListener("visibilitychange", ee);
		let C = null;
		typeof IntersectionObserver == "function" && (C = new IntersectionObserver((e) => {
			v = e.some((e) => e.isIntersecting);
		}, { threshold: .01 }), C.observe(e));
		let w = (e, t) => {
			let n = a.camera, r = [...a.graph.nodes].sort(Dn).reverse();
			for (let i of r) {
				let r = (i.x - n.x) * n.zoom, a = (i.y - n.y) * n.zoom, o = Math.max(24, (i.radius || 16) * On(i.depth) * n.zoom);
				if ((e - r) ** 2 + (t - a) ** 2 <= o ** 2) return i;
			}
			return null;
		}, te = (e) => {
			if (s = requestAnimationFrame(te), !_ || !v) return;
			let l = Math.min(.05, (e - c) / 1e3);
			c = e, a.time += l;
			let { width: u, height: p } = a.size, m = a.camera;
			m.zoom += (m.targetZoom - m.zoom) * .18, m.zoom = Math.max(.6, Math.min(2.2, m.zoom)), m.x += (m.targetX - m.x) * .12, m.y += (m.targetY - m.y) * .12;
			let x = u * .3 / m.zoom, S = p * .3 / m.zoom;
			m.x = Math.max(-x, Math.min(x, m.x + m.vx)), m.y = Math.max(-S, Math.min(S, m.y + m.vy)), m.vx *= .86, m.vy *= .86, Tn(a.graph.nodes, l), or(t, a, {
				width: u,
				height: p,
				reduced: g.current,
				lowPower: r
			}) && (a.tickAt = e), a.visuals = sr(t, a.graph, Date.now());
			for (let e of a.graph.nodes) e.pulseScale && (e.pulseScale += (1 - e.pulseScale) * Math.min(1, l * Lt.pulseDecayPerSec));
			for (let e = a.packets.length - 1; e >= 0; --e) {
				let t = a.packets[e];
				if (t.progress += t.speed * l, t.progress >= 1) {
					let i = a.graph.nodes.find((e) => e.id === t.toId);
					if (i && !n && !r) {
						i.pulseScale = Lt.arrivalPulse;
						for (let e = 0; e < 8; e += 1) {
							let e = Math.random() * Math.PI * 2, n = 28 + Math.random() * 75;
							a.particles.push({
								x: i.x,
								y: i.y,
								vx: Math.cos(e) * n,
								vy: Math.sin(e) * n,
								life: 1,
								color: t.color
							});
						}
					}
					a.speakingId === t.toId && (a.speakingId = null), a.packets.splice(e, 1);
				}
			}
			if (a.selectedEdge = f.current, !(a.packets.length > 0 || a.particles.length > 0 || a.visuals.size > 0 || a.pointer.active || Math.abs(m.vx) + Math.abs(m.vy) > .01 || Math.abs(m.targetZoom - m.zoom) > .001 || Math.abs(m.targetX - m.x) > .5 || Math.abs(m.targetY - m.y) > .5 || a.graph.nodes.some((e) => e.pulseScale && Math.abs(e.pulseScale - 1) > .01))) {
				if (y += 1, a.windowStart ||= e, e - a.windowStart >= 2e3) {
					let t = (e - a.windowStart) / 1e3;
					a.lastStats = {
						fps: Math.round(y / t),
						slow: b,
						frames: y,
						dpr: Math.min(window.devicePixelRatio || 1, o())
					}, h.current?.(a.lastStats), y = 0, b = 0, a.windowStart = e;
				}
				return;
			}
			Wn(i, a, u, p, a.pointer);
			let ee = a.tickAt ? Math.min(1, (e - a.tickAt) / 1200) : 1;
			if (i.save(), i.translate(-m.x * m.zoom, -m.y * m.zoom), i.scale(m.zoom, m.zoom), $n(i, a, ee, g.current), nr(i, a), tr(i, a, ee, d.current, g.current, r), i.restore(), rr(i, a, u, p, l), y += 1, l > .02 && (b += 1), a.windowStart ||= e, e - a.windowStart >= 2e3) {
				let t = (e - a.windowStart) / 1e3;
				a.lastStats = {
					fps: Math.round(y / t),
					slow: b,
					frames: y,
					dpr: Math.min(window.devicePixelRatio || 1, o())
				}, h.current?.(a.lastStats), y = 0, b = 0, a.windowStart = e;
			}
		};
		s = requestAnimationFrame(te);
		let T = null, E = (t) => {
			let n = e.getBoundingClientRect();
			return {
				x: t.clientX - n.left,
				y: t.clientY - n.top
			};
		}, D = (e, t) => {
			let n = a.camera, r = new Map(a.graph.nodes.map((e) => [e.id, e]));
			for (let i of a.graph.edges) {
				let a = r.get(i.from), o = r.get(i.to);
				if (!a || !o) continue;
				let s = (a.x + o.x) / 2, c = (a.y + o.y) / 2 - 18, l = 1e400;
				for (let r = 0; r <= 12; r += 1) {
					let i = r / 12, u = ((1 - i) * (1 - i) * a.x + 2 * (1 - i) * i * s + i * i * o.x - n.x) * n.zoom, d = ((1 - i) * (1 - i) * a.y + 2 * (1 - i) * i * c + i * i * o.y - n.y) * n.zoom;
					l = Math.min(l, Math.hypot(u - e, d - t));
				}
				if (l <= 18) return i;
			}
			return null;
		}, O = (t) => {
			let n = E(t);
			a.pointer = {
				...n,
				active: !0
			};
			let r = w(n.x, n.y);
			T = {
				...n,
				node: r,
				time: performance.now()
			}, r && (a.drag = {
				node: r,
				start: n,
				x0: r.x,
				y0: r.y
			}), e.setPointerCapture?.(t.pointerId);
		}, ne = (e) => {
			let t = E(e);
			if (a.pointer = {
				x: t.x,
				y: t.y,
				active: !0
			}, a.drag) {
				let { node: e, start: n, x0: r, y0: i } = a.drag;
				e.dragging = !0, e.x = r + (t.x - n.x) / a.camera.zoom, e.y = i + (t.y - n.y) / a.camera.zoom, e.tx = e.x, e.ty = e.y;
			} else T && (a.camera.vx = (T.x - t.x) * 6e-4, a.camera.vy = (T.y - t.y) * 6e-4);
		}, re = (e) => {
			let t = E(e), n = T && performance.now() - T.time < 280, r = T && Math.hypot(t.x - T.x, t.y - T.y) < 8;
			if (a.drag && (a.drag.node.dragging = !1, a.drag.node.pinned = !0), a.drag = null, n && r && T?.node) {
				let e = T.node;
				if (d.current === e.id) a.camera.targetX = 0, a.camera.targetY = 0, p.current?.(null), m.current?.(null);
				else {
					let t = a.camera;
					t.targetX = e.x - a.size.width / (2 * t.zoom), t.targetY = e.y - a.size.height / (2 * t.zoom), p.current?.(e);
				}
			} else if (n && r && !T?.node) {
				let e = D(t.x, t.y);
				e ? (p.current?.(null), m.current?.(e)) : (a.camera.targetX = 0, a.camera.targetY = 0, p.current?.(null), m.current?.(null));
			}
			T = null;
		}, ie = (e) => {
			e.preventDefault(), a.camera.targetZoom = Math.max(.6, Math.min(2.2, a.camera.zoom - e.deltaY * .0015));
		}, k = () => {
			a.camera.vx = 0, a.camera.vy = 0, a.camera.targetZoom = 1, a.camera.targetX = 0, a.camera.targetY = 0, m.current?.(null);
			for (let e of a.graph.nodes) e.pinned = !1;
		};
		return e.addEventListener("pointerdown", O), e.addEventListener("pointermove", ne), e.addEventListener("pointerup", re), e.addEventListener("pointerleave", re), e.addEventListener("wheel", ie, { passive: !1 }), e.addEventListener("dblclick", k), () => {
			cancelAnimationFrame(s), S.disconnect(), C?.disconnect(), document.removeEventListener("visibilitychange", ee), e.removeEventListener("pointerdown", O), e.removeEventListener("pointermove", ne), e.removeEventListener("pointerup", re), e.removeEventListener("pointerleave", re), e.removeEventListener("wheel", ie), e.removeEventListener("dblclick", k);
		};
	}, [r, t]), /* @__PURE__ */ (0, R.jsx)("div", {
		className: "n-canvas-wrap",
		children: /* @__PURE__ */ (0, R.jsx)("canvas", {
			ref: l,
			className: "n-canvas",
			"aria-label": "Spielbühne mit Figuren, Aufträgen und Gilden. Tippen wählt und zentriert, Ziehen verschiebt, Pinnen hält fest, Doppelklick setzt zurück. Tastatur: Figuren in der Legende unten.",
			role: "img"
		})
	});
}
// factory/shared/ereignis-sprache.mjs
var lr = Object.freeze({
	orchestrator: "Shinon",
	main: "Vannon",
	editor: "Lhytaria",
	"evil-twin": "Lillith",
	crosscheck: "Jenova",
	"department-manager": "Aoi",
	"team-lead": "Ren",
	thinker: "Sora",
	atomizer: "Mio",
	"static-analyst": "Hana",
	"test-agent": "Rin",
	"art-director": "Mira",
	runner: "Fenn"
}), ur = Object.freeze({
	"legacy-shinon": "orchestrator",
	"legacy-vannon": "main",
	"legacy-lhytaria": "editor",
	"legacy-lillith": "evil-twin",
	"legacy-jenova": "crosscheck",
	kuro: "orchestrator"
});
function dr(e) {
	let t = String(e || "").trim();
	if (!t) return "";
	let n = lr[ur[t.toLowerCase()] || t.toLowerCase()] || t;
	return n.charAt(0).toUpperCase() + n.slice(1);
}
var z = (e, t = "Die Gilde") => dr(e) || t, fr = (e) => typeof e == "string" ? e.replace(/\s+/g, " ").trim() : "", pr = (e, t = 90) => {
	let n = fr(e).replace(/[.!?,;]+$/, "");
	return n ? `„${n.length > t ? `${n.slice(0, t - 1).trimEnd()}…` : n}“` : "";
}, mr = (e) => Array.isArray(e) ? e.length : Math.max(0, Math.trunc(Number(e) || 0)), hr = (e, t, n) => `${mr(e)} ${mr(e) === 1 ? t : n}`, gr = (e, t, n) => `${mr(e)} ${mr(e) === 1 ? t : n}`, _r = (e) => mr(e) === 1 ? "ist" : "sind", vr = Object.freeze({
	queue_wait: "Warten auf einen freien Platz",
	provider_call: "Anfrage an das Modell",
	validation: "Prüfung des Ergebnisses",
	contract: "Prüfung der vereinbarten Form",
	tool: "Werkzeugeinsatz",
	edit: "Änderung an der Arbeit",
	review: "Gegenprüfung",
	handoff: "Übergabe an die nächste Rolle"
}), yr = (e) => vr[String(e || "")] || "ein Arbeitsschritt", br = Object.freeze({
	read_file: "ein Lesewerkzeug",
	write_file: "ein Schreibwerkzeug",
	edit_file: "ein Schreibwerkzeug",
	list_files: "ein Suchwerkzeug",
	search: "ein Suchwerkzeug",
	run_test: "den Prüfstand",
	bash: "das Terminal",
	glob: "ein Suchwerkzeug",
	grep: "ein Suchwerkzeug"
}), xr = (e) => br[String(e || "")] || "ein Werkzeug", Sr = Object.freeze({
	3: ["keine Schlüssel für das Modell konfiguriert waren", "Prüfe den Provider-Zugang, dann kann der Auftrag neu starten."],
	89: ["die Anfrage unbrauchbar war", "Formuliere den Auftrag klarer."],
	90: ["das Modell nicht erreichbar war", "Prüfe den Zugang zum Modell."],
	91: ["der Zugang abgelehnt wurde", "Prüfe den Zugang zum Modell."],
	92: ["der Auftrag nicht starten durfte", "Gib die Rolle frei, dann darf sie arbeiten."],
	93: ["der Auftrag zu groß für das Modell war", "Teile den Auftrag kleiner, dann passt er wieder."],
	94: ["kein Modell verfügbar war", "Ordne der Rolle ein Modell zu, dann kann der Auftrag neu starten."],
	95: ["das Ergebnis nicht die vereinbarte Form hatte", "Sieh dir das Ergebnis an, bevor du es freigibst."],
	96: ["die Weitergabe zu tief wurde", "Kürze die Kette der Weitergabe."],
	97: ["während der Arbeit ein Fehler aufgetreten ist", ""],
	98: ["der Lauf abgebrochen wurde", ""],
	99: ["der Lauf unerwartet endete", "Sieh dir den letzten Schritt dieser Rolle an."]
}), Cr = (e) => {
	let t = Sr[Number(e.exit)];
	if (t) return {
		reason: t[0],
		next: t[1]
	};
	let n = fr(e.status);
	return n === "complete" || n === "done" ? {
		reason: "",
		next: ""
	} : n === "blocked" ? {
		reason: "die Rolle gesperrt ist",
		next: "Öffne die Rolle, dann darf der Auftrag starten."
	} : n === "cancelled" ? {
		reason: "der Lauf abgebrochen wurde",
		next: ""
	} : n === "failed" ? {
		reason: "während der Arbeit ein Fehler aufgetreten ist",
		next: "Sieh dir den letzten Schritt dieser Rolle an."
	} : {
		reason: "",
		next: ""
	};
}, wr = Object.freeze({
	active: "im Einsatz",
	idle: "bereit",
	waiting: "wartend",
	queued: "eingereiht",
	running: "in Arbeit",
	blocked: "blockiert",
	failed: "gescheitert",
	complete: "fertig",
	completed: "fertig",
	done: "fertig",
	cancelled: "abgebrochen"
}), Tr = (e) => wr[String(e || "")] || "", Er = (e) => {
	let t = fr(e.type) || fr(e.quelle);
	return t.startsWith("board.") ? "im Forum eine Antwort eingetroffen ist" : t.startsWith("job.") ? "eine zugewiesene Arbeit beendet wurde" : t.startsWith("input.") || t.startsWith("user.") ? "du eine Nachricht geschickt hast" : "eine neue Meldung eingetroffen ist";
}, Dr = [
	{
		test: (e) => e === "job.queued" || e === "job.added",
		say: (e) => ({
			was: `Ein Auftrag für ${z(e.role)} ist eingegangen und wartet auf einen freien Platz.`,
			warum: "Erst wenn Arbeit frei wird, beginnt die Rolle."
		})
	},
	{
		test: (e) => e === "job.start" || e === "job.claim" || e === "agent.run",
		say: (e) => ({ was: `${z(e.role)} hat den Auftrag übernommen und arbeitet daran.` })
	},
	{
		test: (e) => e === "job.worktree",
		say: (e) => ({
			was: e.worktree ? `${z(e.role)} arbeitet im Fabrik-Arbeitsbaum ${e.worktree}.` : `${z(e.role)} hat keinen Fabrik-Arbeitsbaum; Schreiben bleibt gesperrt.`,
			warum: "Nur ein Klon der Fabrik ist ein erlaubtes Schreibziel."
		})
	},
	{
		test: (e) => e === "job.waiting",
		say: (e) => ({
			was: `${z(e.role)} pausiert bis zur nächsten Runde.`,
			warum: "Die Rolle sammelt erst die Antworten der anderen ein."
		})
	},
	{
		test: (e) => e === "job.end" || e === "job.finished",
		say: (e) => {
			let t = Cr(e);
			return t.reason ? {
				was: `${z(e.role)} hat den Auftrag abgebrochen, weil ${t.reason}.`,
				warum: "Ohne fertigen Auftrag fehlt dieser Schritt im Ergebnis.",
				dann: t.next
			} : { was: `${z(e.role)} hat den Auftrag abgeschlossen und das Ergebnis abgegeben.` };
		}
	},
	{
		test: (e) => e === "job.contract",
		say: (e) => e.ok || e.status === "complete" ? { was: `${z(e.role)} hat ein Ergebnis in der vereinbarten Form abgegeben.` } : {
			was: `${z(e.role)} hat ein Ergebnis abgegeben, das die vereinbarte Form nicht erfüllt.`,
			dann: "Lass die Rolle nachbessern, bevor du das Ergebnis freigibst."
		}
	},
	{
		test: (e) => e === "job.contract_normalized",
		say: (e) => ({ was: `${z(e.role)} hat das Ergebnis in die vereinbarte Form gebracht.` })
	},
	{
		test: (e) => e === "job.contract_repair",
		say: (e) => ({
			was: `${z(e.role)} hat ein Ergebnis mit einem unvollständigen Feld abgegeben und bekommt eine gezielte Nachbesserung.`,
			warum: `Das Feld ${e.feld || "im Vertrag"} fehlt oder ist unbrauchbar.`,
			dann: "Warte auf die nachgebesserte Abgabe."
		})
	},
	{
		test: (e) => e === "llm.tool_call_repair",
		say: (e) => ({
			was: `Der Aufruf bei ${e.provider || "dem Anbieter"} wurde wegen einer verwaisten Werkzeugantwort bereinigt und wiederholt.`,
			warum: "Eine Werkzeugantwort ohne zugehörigen Aufruf nimmt der Anbieter nicht an.",
			dann: "Kein Eingriff nötig, der Lauf geht weiter."
		})
	},
	{
		test: (e) => e === "job.result_refused",
		say: (e) => ({
			was: `${z(e.role)} hat ein Ergebnis abgegeben, das keinen Diff und keine gemessene Zahl trägt.`,
			warum: "Ein Bericht ohne prüfbares Ergebnis ist keine Arbeit.",
			dann: "Lass die Rolle den Diff oder die Messung nachliefern."
		})
	},
	{
		test: (e) => e === "job.result_escalated",
		say: (e) => ({
			was: `Das Ergebnis von ${z(e.role)} ist strittig; die nächste Ebene entscheidet.`,
			warum: "Die Rolle hat kein prüfbares Ergebnis geliefert.",
			dann: "Warte auf die Entscheidung des Panels."
		})
	},
	{
		test: (e) => e === "job.inbox_delivered",
		say: (e) => ({
			was: `${z(e.role)} hat eine neue Nachricht erhalten.`,
			warum: e.gekuerzt || e.trimmed ? "Sie wurde gekürzt, damit sie in den Auftrag passt." : ""
		})
	},
	{
		test: (e) => e === "job.resume_context",
		say: (e) => ({ was: `${z(e.role)} nimmt die Arbeit nach einer Unterbrechung wieder auf.` })
	},
	{
		test: (e) => e === "job.resume_skipped",
		say: (e) => ({
			was: `${z(e.role)} setzt die frühere Arbeit nicht fort.`,
			warum: "Die Rolle beginnt neu, statt mit altem Stand zu raten."
		})
	},
	{
		test: (e) => e === "job.workspace",
		say: (e) => ({
			was: `${z(e.role)} arbeitet in einem eigenen Bereich.`,
			warum: e.readOnly ? "Der Bereich ist nur lesbar; Änderungen brauchen eine Freigabe." : ""
		})
	},
	{
		test: (e) => e === "job.release",
		say: (e) => ({ was: `${z(e.role)} hat die Arbeit zur Freigabe vorgelegt.` })
	},
	{
		test: (e) => e === "job.priority_changed",
		say: (e) => ({
			was: `Ein Auftrag für ${z(e.role)} wurde in der Reihenfolge nach vorn oder hinten gestellt.`,
			warum: "Die Warteschlange arbeitet ihn jetzt früher oder später ab."
		})
	},
	{
		test: (e) => e === "job.task_changed",
		say: (e) => ({
			was: "Der Text eines wartenden Auftrags wurde geändert.",
			warum: "Der Agent liest beim Start den neuen Text, nicht den alten."
		})
	},
	{
		test: (e) => e === "job.state_refused",
		say: () => ({ was: "Die Fabrik hat einen Wechsel des Zustands abgelehnt, weil die Regel ihn nicht erlaubt." })
	},
	{
		test: (e) => e === "job.outcome_error",
		say: (e) => ({
			was: `${z(e.role)} konnte das Ergebnis nicht festhalten.`,
			warum: "Die Aufzeichnung dieses Auftrags ist damit unvollständig."
		})
	},
	{
		test: (e) => e === "queue.pump_error",
		say: () => ({
			was: "Die Fabrik konnte in diesem Takt keine neue Arbeit starten.",
			warum: "Der Fehler steht im Ablauf; der nächste Takt versucht es erneut."
		})
	},
	{
		test: (e) => e === "heartbeat.error",
		say: () => ({
			was: "Der Taktgeber der Fabrik hat in diesem Durchlauf gefehlt.",
			warum: "Der Fehler steht im Ablauf; der nächste Takt versucht es erneut."
		})
	},
	{
		test: (e) => e === "llm.request",
		say: (e) => ({ was: `${z(e.role)} hat das Modell um Rat gefragt.` })
	},
	{
		test: (e) => e === "llm.response" || e === "llm.done",
		say: (e) => ({ was: `${z(e.role)} hat eine Antwort vom Modell erhalten.` })
	},
	{
		test: (e) => e === "llm.fehler",
		say: (e) => ({
			was: `Die Anfrage von ${z(e.role)} an das Modell ist gescheitert.`,
			warum: "Die Fabrik sucht einen anderen Weg, statt den Auftrag zu verlieren."
		})
	},
	{
		test: (e) => e === "llm.transport_fehler",
		say: (e) => ({
			was: `Die Verbindung zum Modell brach bei ${z(e.role)} ab.`,
			warum: "Die Fabrik versucht es erneut."
		})
	},
	{
		test: (e) => e === "llm.finalize",
		say: (e) => ({ was: `${z(e.role)} hat den Austausch mit dem Modell beendet.` })
	},
	{
		test: (e) => e === "tool.call",
		say: (e) => e.ok === !1 ? { was: `${z(e.role)} hat ${xr(e.werkzeug || e.name)} versucht; das Werkzeug hat einen Fehler gemeldet.` } : { was: `${z(e.role)} hat ${xr(e.werkzeug || e.name)} benutzt.` }
	},
	{
		test: (e) => e === "capability.denied",
		say: (e) => ({
			was: `${z(e.role)} wollte ${xr(e.werkzeug || e.tool)}, aber diese Vollmacht fehlt.`,
			dann: "Vergib die Vollmacht, wenn die Rolle sie braucht."
		})
	},
	{
		test: (e) => e === "capability.resolved",
		say: (e) => ({ was: `${z(e.role)} hat ${hr(e.tools, "Vollmacht", "Vollmachten")} für diesen Auftrag erhalten.` })
	},
	{
		test: (e) => e.startsWith("hook."),
		say: (e) => ({
			was: `${z(e.role)} hat gegen eine Sperre gearbeitet; die Fabrik hat die Aktion gestoppt.`,
			warum: "Die Sperre schützt den vereinbarten Rahmen."
		})
	},
	{
		test: (e) => e === "permission.requested",
		say: (e) => ({
			was: `${z(e.role)} braucht deine Freigabe für ${xr(e.commandKey)} und wartet.`,
			dann: "Gib frei oder lehne ab, dann läuft der Auftrag weiter."
		})
	},
	{
		test: (e) => e === "factory.terminal",
		say: (e) => ({ was: `${z(e.role)} hat das Terminal im eigenen Bereich benutzt.` })
	},
	{
		test: (e) => e === "handoff.prepared",
		say: (e) => ({
			was: `${z(e.role)} hat die Übergabe an die nächste Rolle vorbereitet.`,
			warum: mr(e.entries) ? `Sie trägt ${mr(e.entries)} Angaben aus der bisherigen Arbeit.` : ""
		})
	},
	{
		test: (e) => e === "midturn.note",
		say: (e) => ({ was: `${z(e.role)} hat mitten in der Arbeit eine Notiz festgehalten.` })
	},
	{
		test: (e) => e === "routing.pick" || e === "routing.model",
		say: (e) => ({ was: `${z(e.role)} läuft über das gewählte Modell.` })
	},
	{
		test: (e) => e === "routing.fallback" || e === "routing.bound_fallback" || e === "routing.contract_advance",
		say: (e) => ({
			was: `${z(e.role)} musste den Weg wechseln, weil der erste Weg nicht antwortete.`,
			warum: "Der Auftrag läuft weiter, statt zu scheitern."
		})
	},
	{
		test: (e) => e === "routing.contract_retry" || e === "routing.retry_abort",
		say: (e) => ({
			was: `${z(e.role)} hat einen zweiten Versuch bekommen.`,
			warum: "Der erste Versuch hat die vereinbarte Form nicht getroffen."
		})
	},
	{
		test: (e) => e === "routing.key_wait" || e === "routing.rotation",
		say: (e) => ({ was: `${z(e.role)} wartet, bis ein Zugang zum Modell frei wird.` })
	},
	{
		test: (e) => e === "routing.tools_required",
		say: (e) => ({ was: `${z(e.role)} hat die Werkzeuge erhalten, die der Auftrag verlangt.` })
	},
	{
		test: (e) => e === "routing.no_pool_model",
		say: (e) => ({
			was: `${z(e.role)} hat keinen Weg zum Modell gefunden.`,
			warum: e.detail ? String(e.detail) : "Kein Kandidat im Pool."
		})
	},
	{
		test: (e) => e === "routing.tools_filtered",
		say: (e) => ({ was: `Die Fabrik hat ${hr(e.verworfen, "Werkzeug", "Werkzeuge")} aus der Auswahl genommen, weil sie nicht zum Auftrag passten.` })
	},
	{
		test: (e) => e === "routing.done",
		say: (e) => ({ was: `${z(e.role)} hat den Modellaufruf abgeschlossen.` })
	},
	{
		test: (e) => e === "routing.score_error",
		say: () => ({ was: "Die Bewertung des Wegs ließ sich nicht speichern; der Lauf blieb davon unberührt." })
	},
	{
		test: (e) => e === "routing.dispatch",
		say: (e) => ({ was: `${z(e.role)} hat einen Auftrag auf den Weg geschickt.` })
	},
	{
		test: (e) => e === "routing.agent_spawn",
		say: (e) => ({ was: `${z(e.role)} ist neu in der Gilde und einsatzbereit.` })
	},
	{
		test: (e) => e === "routing.agent_retired",
		say: (e) => ({ was: `${z(e.role)} ist aus dem Dienst geschieden.` })
	},
	{
		test: (e) => e === "routing.role_switch",
		say: (e) => e.action === "remove" ? { was: `Die Rolle ${z(e.role)} ist aus der Fabrik entfernt worden.` } : { was: `Die Rolle ${z(e.role)} ist neu in der Fabrik.` }
	},
	{
		test: (e) => e === "routing.role_mode",
		say: (e) => ({ was: `${z(e.role)} hat ihren Arbeitsmodus gewechselt.` })
	},
	{
		test: (e) => e === "board.post",
		say: (e) => ({ was: `${z(e.author)} hat eine Frage im Forum geöffnet.` })
	},
	{
		test: (e) => e === "board.comment" || e === "board.answered",
		say: (e) => pr(e.body) ? { was: `${z(e.author || e.role)} hat im Forum geantwortet. Der Wortlaut ist ${pr(e.body)}.` } : { was: `${z(e.author || e.role)} hat im Forum geantwortet, ohne einen Text mitzugeben.` }
	},
	{
		test: (e) => e === "board.delivered",
		say: (e) => ({ was: `${z(e.von || e.author)} hat ${z(e.role, "eine Rolle")} eine Frage geschickt.` })
	},
	{
		test: (e) => e === "board.seen" || e === "board.fetch",
		say: (e) => ({ was: `${z(e.role || e.author)} hat die Frage im Forum gelesen.` })
	},
	{
		test: (e) => e === "board.closed",
		say: () => ({ was: "Eine Frage im Forum ist geschlossen." })
	},
	{
		test: (e) => e === "board.midturn",
		say: (e) => ({ was: `${z(e.role)} hat dem Forum eine Zwischenmeldung geschickt.` })
	},
	{
		test: (e) => e === "mission.stage",
		say: (e) => ({ was: `Der Auftrag ist in die Etappe ${yr(e.stage)} gegangen.` })
	},
	{
		test: (e) => e === "mission.complete",
		say: () => ({ was: "Der Auftrag ist abgeschlossen." })
	},
	{
		test: (e) => e === "mission.blocked",
		say: (e) => ({
			was: `Der Auftrag steht, weil ${yr(e.stage)} nicht weitergeht.`,
			dann: "Entscheide den offenen Punkt, sonst bleibt der Auftrag stehen."
		})
	},
	{
		test: (e) => e === "mission.plan",
		say: (e) => ({ was: `Der Auftrag hat einen Plan mit ${hr(e.steps, "Schritt", "Schritten")} erhalten.` })
	},
	{
		test: (e) => e === "mission.plan_rejected",
		say: () => ({
			was: "Der Plan wurde abgelehnt, weil er die vereinbarte Form nicht erfüllt.",
			dann: "Sieh dir den Plan an, bevor der Auftrag weiterläuft."
		})
	},
	{
		test: (e) => e === "mission.plan_derived",
		say: (e) => ({
			was: `Die Etappe ${yr(e.stage)} hat die Runtime getragen. Der Plan kam aus Kind-Ergebnis, Mechanik oder fester Folge.`,
			warum: "Delegiert wurde zuerst; den Rest liest die Runtime danach, statt ihn vom Modell im selben Zug zu verlangen."
		})
	},
	{
		test: (e) => e === "mission.plan_missing",
		say: (e) => ({
			was: `Der Auftrag ist ohne lesbaren Plan in die Etappe ${yr(e.stage)} gegangen.`,
			warum: "Die Prüfung trägt die feste Stufenfolge allein, bis ein Plan vorliegt.",
			dann: "Sieh dir die Planung an, wenn der Auftrag hängen bleibt."
		})
	},
	{
		test: (e) => e === "mission.stage_retry",
		say: (e) => ({
			was: `Die Etappe ${yr(e.stage)} startet neu (Versuch ${mr(e.versuch) || 1} von ${mr(e.maxVersuche) || 1}).`,
			warum: "Der vorherige Versuch wurde nicht abgenommen; die Mission bleibt laufen."
		})
	},
	{
		test: (e) => e === "mission.stage_retry_error",
		say: () => ({
			was: "Die Etappe konnte nicht neu starten.",
			dann: "Prüfe den Auftrag, sonst bleibt er stehen."
		})
	},
	{
		test: (e) => e === "mission.revised",
		say: (e) => ({ was: `Der Auftrag wurde überarbeitet; ${mr(e.affected) || mr(e.betroffen)} laufende Arbeiten gelten als überholt.` })
	},
	{
		test: (e) => e === "mission.resumed",
		say: () => ({ was: "Der Auftrag läuft nach einer Unterbrechung weiter." })
	},
	{
		test: (e) => e === "mission.stall",
		say: (e) => ({
			was: `Der Auftrag steht seit ${Math.max(1, Math.trunc(Number(e.minutes) || 1))} Minuten still.`,
			dann: "Prüfe, ob eine Rolle auf eine Antwort von dir wartet."
		})
	},
	{
		test: (e) => e === "mission.report",
		say: (e) => ({ was: `Ein Bericht zur Etappe ${yr(e.stage)} ist eingegangen.` })
	},
	{
		test: (e) => e === "escalation.open",
		say: (e) => ({
			was: "Ein offener Fall wartet auf dich.",
			warum: `${z(e.owner, "Eine Rolle")} führt ihn, entscheiden musst du.`,
			dann: "Entscheide den Fall, sonst bleibt der Auftrag stehen."
		})
	},
	{
		test: (e) => e === "escalation.resolve",
		say: (e) => e.changed === !1 ? { was: "Der offene Fall war bereits entschieden." } : { was: "Der offene Fall ist entschieden und die Arbeit kann weiterlaufen." }
	},
	{
		test: (e) => e.startsWith("escalation."),
		say: () => ({
			was: "Ein Fall konnte nicht weitergegeben werden und bleibt offen.",
			dann: "Sieh dir den Fall an; ohne Entscheidung stockt der Auftrag."
		})
	},
	{
		test: (e) => e === "mission.marker_skipped" || e === "mission.complete_skipped",
		say: (e) => ({
			was: `Eine Etappe wurde nicht abgehakt, weil ${yr(e.stage)} noch offen ist.`,
			dann: "Schließe die Etappe ab, sonst bleibt der Auftrag an dieser Stelle stehen."
		})
	},
	{
		test: (e) => e === "mission.stage_recovered" || e === "mission.legacy_adopted" || e === "mission.replanned",
		say: (e) => ({ was: `Der Auftrag wurde in der Etappe ${yr(e.stage)} fortgesetzt, ohne neu zu beginnen.` })
	},
	{
		test: (e) => e === "mission.rights_decided" || e === "mission.rights_revoked",
		say: (e) => ({ was: `Die Vollmachten für den Auftrag wurden neu festgelegt, ${mr(e.tools) || "keine"} stehen offen.` })
	},
	{
		test: (e) => e === "mission.falsification_block" || e === "mission.advance_error",
		say: () => ({
			was: "Der Auftrag konnte die nächste Etappe nicht erreichen, weil eine Prüfung dazwischen steht.",
			dann: "Sieh dir die Prüfung an; der Auftrag wartet auf deine Entscheidung."
		})
	},
	{
		test: (e) => e === "mission.release_marker",
		say: () => ({ was: "Der Auftrag hat die Freigabe als erreichte Etappe vermerkt." })
	},
	{
		test: (e) => e.startsWith("mission."),
		say: (e) => ({ was: `Der Fortschritt des Auftrags in der Etappe ${yr(e.stage)} wurde festgehalten.` })
	},
	{
		test: (e) => e === "progression.level_up",
		say: (e) => ({
			was: `${z(e.role)} ist auf Stufe ${Math.trunc(Number(e.level) || 1)} gestiegen.`,
			warum: "Die Rolle hat genug Erfahrung für den nächsten Grad gesammelt."
		})
	},
	{
		test: (e) => e === "skill.activated",
		say: (e) => ({ was: `${z(e.role)} setzt die Fähigkeit ${pr(e.skillName, 40) || "aus dem eigenen Vorrat"} ein.` })
	},
	{
		test: (e) => e === "skill.outjob.done",
		say: (e) => ({ was: `${z(e.role)} hat die Fähigkeit ${pr(e.skillName, 40) || "aus der Arbeit"} fertig geschmiedet.` })
	},
	{
		test: (e) => e.startsWith("skill.outjob."),
		say: (e) => ({ was: `${z(e.role)} schmiedet aus der Arbeit eine neue Fähigkeit.` })
	},
	{
		test: (e) => e === "skill.fused",
		say: (e) => ({ was: `${z(e.role)} hat ${mr(e.fusedNames)} Fähigkeiten zu ${pr(e.name || e.skillName, 40) || "einer neuen"} verschmolzen.` })
	},
	{
		test: (e) => e === "skill.sync_error",
		say: () => ({ was: "Eine Fähigkeit konnte nicht festgehalten werden; der Lauf blieb davon unberührt." })
	},
	{
		test: (e) => e === "skill.prefs",
		say: (e) => ({ was: `${z(e.role)} hat festgelegt, wie eigene Fähigkeiten entstehen.` })
	},
	{
		test: (e) => e === "guild.select" || e === "guild.identity",
		say: (e) => ({ was: `${z(e.role)} wurde für diesen Auftrag aus der Gilde gewählt.` })
	},
	{
		test: (e) => e === "guild.team.changed",
		say: () => ({ was: "Die Besetzung der Gilde hat sich geändert und ist nachgezogen." })
	},
	{
		test: (e) => e === "guild.pool.compressed" || e === "identity.pool.compressed",
		say: () => ({ was: "Die Gilde wurde aufgeräumt, damit Platz für tragfähige Rollen bleibt." })
	},
	{
		test: (e) => e.startsWith("skill.") || e.startsWith("identity.") || e.startsWith("guild."),
		say: (e) => ({
			was: `${z(e.role || e.name)} hat den eigenen Stand in der Gilde nachgezogen.`,
			warum: Tr(e.status) ? `Die Rolle meldet sich als ${Tr(e.status)}.` : ""
		})
	},
	{
		test: (e) => e === "agent.spawn",
		say: (e) => ({ was: `${z(e.role)} ist neu in der Gilde und einsatzbereit.` })
	},
	{
		test: (e) => e === "agent.retired",
		say: (e) => ({ was: `${z(e.role)} ist aus dem Dienst geschieden.` })
	},
	{
		test: (e) => e === "role.added",
		say: (e) => ({ was: `Die Rolle ${z(e.role || e.name)} ist neu in der Fabrik.` })
	},
	{
		test: (e) => e === "role.removed",
		say: () => ({ was: "Eine Rolle ist aus der Fabrik entfernt worden." })
	},
	{
		test: (e) => e === "release.ready",
		say: (e) => ({
			was: `Die Freigabe steht bereit und umfasst ${Math.trunc(Number(e.files) || 0)} Dateien.`,
			dann: "Prüfe die Änderungen und gib frei oder lehne ab."
		})
	},
	{
		test: (e) => e === "release.blocked",
		say: () => ({ was: "Die Freigabe wurde gestoppt, weil eine Prüfung nicht bestanden ist." })
	},
	{
		test: (e) => e === "release.complete",
		say: () => ({ was: "Die Freigabe ist abgeschlossen und die Arbeit ist übernommen." })
	},
	{
		test: (e) => e === "release.error" || e === "release.prepare_error" || e === "release.advance_error",
		say: () => ({
			was: "Die Freigabe ist mit einem Fehler stehen geblieben.",
			dann: "Prüfe den Stand, bevor du erneut freigibst."
		})
	},
	{
		test: (e) => e === "release.conflict",
		say: () => ({ was: "Die Freigabe passte nicht zum aktuellen Stand und wurde nicht ausgeführt." })
	},
	{
		test: (e) => e.startsWith("release."),
		say: () => ({ was: "Der Stand der Freigabe wurde nachgezogen." })
	},
	{
		test: (e) => e === "patch.plan",
		say: (e) => ({ was: `Ein Änderungsvorschlag für ${Math.trunc(Number(e.files) || 0)} Dateien liegt bereit.` })
	},
	{
		test: (e) => e === "patch.apply",
		say: () => ({ was: "Der Änderungsvorschlag wurde angewendet und ist jetzt Teil der Arbeit." })
	},
	{
		test: (e) => e === "patch.refused",
		say: () => ({ was: "Der Änderungsvorschlag wurde abgelehnt und nicht angewendet." })
	},
	{
		test: (e) => e === "workspace.register",
		say: (e) => ({
			was: "Ein Arbeitsbereich wurde geöffnet.",
			warum: e.readOnly ? "Er ist nur lesbar, Änderungen brauchen eine Freigabe." : ""
		})
	},
	{
		test: (e) => e === "workspace.remove",
		say: () => ({ was: "Ein Arbeitsbereich wurde geschlossen und aus der Liste genommen." })
	},
	{
		test: (e) => e === "manager.heartbeat",
		say: (e) => ({ was: `Der Leitstand ist wach und hält ${mr(e.activity)} Meldungen im Blick.` })
	},
	{
		test: (e) => e === "manager.wait" || e === "manager.wait_timeout",
		say: (e, t) => ({
			was: `${z(e.role)} wartet auf die Antwort einer anderen Rolle.`,
			warum: t === "manager.wait_timeout" ? "Die Wartezeit ist überschritten, der Leitstand greift ein." : ""
		})
	},
	{
		test: (e) => e === "manager.wake" || e === "manager.activity_wake",
		say: (e) => ({ was: `${z(e.role)} wurde geweckt, weil ${Er(e)}.` })
	},
	{
		test: (e) => e === "manager.wake_deferred" || e === "manager.activity_pending",
		say: (e) => ({ was: `Eine Meldung für ${z(e.role)} bleibt liegen, bis die Rolle wieder frei ist.` })
	},
	{
		test: (e) => e.startsWith("manager."),
		say: (e) => ({ was: `Der Leitstand hat den Ablauf von ${z(e.role)} nachgezogen.` })
	},
	{
		test: (e) => e === "daemon.unhandled_rejection",
		say: () => ({
			was: "Ein Fehler außerhalb eines Auftrags wurde abgefangen; die Fabrik bleibt an.",
			dann: "Sieh dir die Meldung an, wenn sich etwas verändert."
		})
	},
	{
		test: (e) => e.startsWith("bootstrap."),
		say: (e) => e.grund === "production" ? { was: "Die Fabrik startet mit dem vorhandenen Bestand; ein neuer Startbestand wurde in Produktion nicht angelegt." } : e.fehler ? {
			was: "Der Startbestand konnte nicht angelegt werden.",
			dann: "Prüfe den Start, sonst bleibt die Bühne leer."
		} : { was: "Die Fabrik hat ihren Startbestand angelegt. Katalog, Besetzung und Team stehen." }
	},
	{
		test: (e) => e === "daemon.start" || e === "daemon.recover",
		say: (e) => ({ was: e.jobs === void 0 ? "Die Fabrik ist gestartet und nimmt Arbeit an." : `Die Fabrik hat ${mr(e.jobs)} offene Arbeiten nach dem Neustart übernommen.` })
	},
	{
		test: (e) => e === "daemon.stop",
		say: () => ({ was: "Die Fabrik ist angehalten und gibt keine Arbeit mehr aus." })
	},
	{
		test: (e) => e === "daemon.boot_error" || e === "daemon.recover_status",
		say: () => ({
			was: "Die Fabrik konnte nicht sauber starten.",
			dann: "Sieh dir den Startbericht an, bevor neue Aufträge laufen."
		})
	},
	{
		test: (e) => e === "http.listen",
		say: () => ({ was: "Die Fabrik ist auf diesem Rechner erreichbar und bereit für Aufträge." })
	},
	{
		test: (e) => e === "recovery.error",
		say: () => ({ was: "Die Fabrik konnte verwaiste Arbeit nicht übernehmen; sie bleibt offen." })
	},
	{
		test: (e) => e.startsWith("recovery."),
		say: () => ({ was: "Die Fabrik hat nach verwaister Arbeit gesucht und sie übernommen." })
	},
	{
		test: (e) => e === "event.dispatch",
		say: (e) => ({ was: `Die Fabrik hat ${hr(e.done, "Meldung", "Meldungen")} zugestellt und ${mr(e.ignored)} übersprungen, weil sie schon erledigt waren.` })
	},
	{
		test: (e) => e.startsWith("event."),
		say: () => ({ was: "Eine Meldung konnte nicht zugestellt werden; die Fabrik versucht es erneut." })
	},
	{
		test: (e) => e === "capabilities.sync" || e === "capabilities.refresh",
		say: (e) => ({
			was: "Die Fabrik hat die Liste der Modelle und ihrer Fähigkeiten abgeglichen.",
			warum: mr(e.rows || e.updated) ? `${gr(e.rows || e.updated, "Eintrag", "Einträge")} ${_r(e.rows || e.updated)} jetzt bekannt.` : ""
		})
	},
	{
		test: (e) => e.startsWith("capabilities."),
		say: () => ({ was: "Der Abgleich der Modelle ist gescheitert; die Fabrik arbeitet mit dem letzten Stand." })
	},
	{
		test: (e) => e === "user.message",
		say: (e) => ({ was: `Du hast ${z(e.role)} eine Nachricht geschickt.` })
	},
	{
		test: (e) => e === "input.classified",
		say: (e) => ({ was: `Eine Nachricht an ${z(e.role)} ist eingeordnet und liegt bereit.` })
	},
	{
		test: (e) => e === "input.unclassified",
		say: (e) => ({ was: `Eine Nachricht an ${z(e.role)} ließ sich nicht einordnen und liegt als Hinweis bereit.` })
	},
	{
		test: (e) => e === "input.impact",
		say: (e) => ({ was: `Die Änderung am Auftrag betrifft ${mr(e.affected)} laufende Arbeiten.` })
	},
	{
		test: (e) => e.startsWith("intake."),
		say: () => ({ was: "Eine Anfrage ist angenommen und einer Spur zugeordnet." })
	},
	{
		test: (e) => e === "context.overflow",
		say: (e) => ({
			was: `${z(e.role)} konnte den Auftrag nicht vollständig aufnehmen, weil er zu groß war.`,
			dann: "Teile den Auftrag kleiner, dann passt er wieder."
		})
	},
	{
		test: (e) => e === "context.recovery" || e === "context.prompt",
		say: (e) => ({ was: `${z(e.role)} hat den Inhalt gekürzt, damit der Auftrag in den verfügbaren Platz passt.` })
	},
	{
		test: (e) => e === "compression.applied",
		say: (e) => ({ was: `Die Fabrik hat ${mr(e.savedBytes)} Zeichen gespart, damit der Auftrag in den Platz passt.` })
	},
	{
		test: (e) => e === "compression.skipped",
		say: () => ({ was: "Die Fabrik hat nichts gekürzt, weil genug Platz war." })
	},
	{
		test: (e) => e === "compression.error",
		say: () => ({ was: "Das Kürzen ist gescheitert; der Auftrag lief unverändert weiter." })
	},
	{
		test: (e) => e === "session.context",
		say: (e) => ({ was: `${z(e.role)} hat ${mr(e.notes)} Notizen für den weiteren Verlauf im Blick.` })
	},
	{
		test: (e) => e.startsWith("session."),
		say: () => ({ was: "Eine Notiz konnte nicht festgehalten werden; sie fehlt im Bericht." })
	},
	{
		test: (e) => e === "swarm.plan",
		say: (e) => ({ was: `Ein Schwarm aus ${hr(e.jobs, "Rolle", "Rollen")} wurde für den Auftrag geplant.` })
	},
	{
		test: (e) => e === "swarm.hierarchy",
		say: () => ({ was: "Ein Auftrag mit mehreren Ebenen wurde aufgebaut." })
	},
	{
		test: (e) => e === "review.independence",
		say: () => ({ was: "Eine Prüfung wurde gegen eine unabhängige zweite Sicht gehalten." })
	},
	{
		test: (e) => e === "relation.evidence",
		say: (e) => ({ was: `${z(e.reviewerRole || e.role)} hat ${hr(e.findings, "Befund", "Befunde")} gegen die Arbeit gelegt.` })
	},
	{
		test: (e) => e === "relation.turn",
		say: (e) => ({ was: `${z(e.role)} hat die nächste Runde der Gegenprüfung begonnen.` })
	},
	{
		test: (e) => e === "relation.error",
		say: () => ({ was: "Die Gegenprüfung konnte nicht fortgesetzt werden; der Befund bleibt offen." })
	},
	{
		test: (e) => e === "queue.whitelist_blocked",
		say: (e) => ({ was: `${z(e.role)} durfte nicht starten, weil die Rolle nicht freigegeben ist.` })
	},
	{
		test: (e) => e === "queue.blocked_unsafe",
		say: (e) => ({ was: `${z(e.role)} wurde nicht gestartet, weil der Auftrag unsicher ist und keinen Schreibzugriff bekommt.` })
	},
	{
		test: (e) => e === "job.last_run_skipped",
		say: () => ({ was: "Der vorige Lauf wurde nicht fortgesetzt; der neue beginnt von vorn." })
	},
	{
		test: (e) => e === "job.last_run_context",
		say: () => ({ was: "Der vorige Lauf wird gelesen, damit der neue dort weitermacht, wo er aufgehoert hat." })
	},
	{
		test: (e) => e === "ledger.cancel",
		say: (e) => ({ was: `${z(e.role)} hat den Auftrag samt Folgearbeiten abgebrochen.` })
	},
	{
		test: (e) => e === "repair.approval_pending",
		say: (e) => ({
			was: `Eine Reparatur für ${z(e.role)} wartet auf deine Freigabe.`,
			warum: "Automatische Reparatur läuft nur mit deinem Opt-in oder Schreibrecht im Workspace.",
			dann: "Gib die Reparatur frei oder lehne sie ab."
		})
	},
	{
		test: (e) => e === "repair.approval_error",
		say: () => ({
			was: "Die Reparatur-Freigabe konnte nicht vorbereitet werden.",
			dann: "Die Arbeit bleibt stehen, bis du entscheidest."
		})
	},
	{
		test: (e) => e === "repair.blocking_queued",
		say: (e) => ({ was: `Eine Reparatur für ${z(e.role)} wurde eingereiht.` })
	},
	{
		test: (e) => e === "continuation.queued",
		say: (e) => ({
			was: `${z(e.role)} setzt die offene Arbeit in einer neuen Runde fort.`,
			warum: "Die vorige Runde blieb offen oder scheiterte am Vertrag, ohne dass die Arbeit erledigt ist.",
			dann: "Die Fortsetzung übernimmt die bisherige Arbeit und bringt sie zu Ende."
		})
	},
	{
		test: (e) => e === "continuation.limit_reached",
		say: (e) => ({
			was: `Die Fortsetzung von ${z(e.role)} hat die erlaubte Zahl an Runden erreicht.`,
			warum: "Weitere automatische Fortsetzungen würden die Kette endlos verlängern.",
			dann: "Sieh dir die offene Arbeit an und entscheide über den nächsten Schritt."
		})
	},
	{
		test: (e) => e === "continuation.approval_pending",
		say: (e) => ({
			was: `Eine Fortsetzung für ${z(e.role)} wartet auf deine Freigabe.`,
			warum: "Automatische Fortsetzung läuft nur mit deinem Opt-in oder Schreibrecht im Workspace.",
			dann: "Gib die Fortsetzung frei oder lehne sie ab."
		})
	},
	{
		test: (e) => e === "continuation.sweep_error",
		say: () => ({
			was: "Die Prüfung auf offene Fortsetzungen konnte nicht abgeschlossen werden.",
			dann: "Die offene Arbeit bleibt sichtbar und wird beim nächsten Durchgang erneut geprüft."
		})
	},
	{
		test: (e) => e.startsWith("battle."),
		say: () => ({ was: "Das Team-Meeting hat eine Runde abgeschlossen." })
	},
	{
		test: (e) => e.startsWith("github.integration_line") && e !== "github.integration_line",
		say: () => ({
			was: "Die Prüfung des Zweigs ist nicht abgeschlossen worden.",
			warum: "Der Befund bleibt offen, die übrige Arbeit läuft weiter."
		})
	},
	{
		test: (e) => e === "github.integration_line",
		say: () => ({
			was: "Die Fabrik hat den Zweig gegen den Hauptstand gelegt und geprüft.",
			warum: "Ein Zweig gilt erst als sauber, wenn er diesen Vergleich besteht."
		})
	},
	{
		test: (e) => e.startsWith("github.qa."),
		say: (e) => ({ was: e.approved === !1 ? "Die Prüfung des Zweigs wurde abgelehnt." : "Die Prüfung des Zweigs ist gelaufen." })
	},
	{
		test: (e) => e === "github.issues.listed",
		say: (e) => ({
			was: `Die Fabrik hat die Issues von ${e.repo || "dem verbundenen Repository"} durchsucht${Number.isFinite(e.count) ? ` und ${e.count} Treffer gefunden` : ""}.`,
			warum: "Die Auswahl kommt aus der GitHub-Suche, nicht aus einer Vermutung."
		})
	},
	{
		test: (e) => e === "github.issue.selected",
		say: (e) => ({
			was: `Die Fabrik hat Issue ${e.repo && e.number ? `${e.repo}#${e.number}` : "aus dem verbundenen Repository"} als Arbeitsgrundlage gewählt.`,
			warum: "Nur ein gewähltes Issue wird zur Aufgabe, die Suche allein nicht."
		})
	},
	{
		test: (e) => e === "forum.post_error",
		say: () => ({ was: "Eine Chronik-Meldung konnte nicht geschrieben werden; der Vorgang selbst lief weiter." })
	},
	{
		test: (e) => e.startsWith("config."),
		say: () => ({ was: "Die Einstellungen der Fabrik wurden geändert und gelten ab sofort." })
	},
	{
		test: (e) => e === "stage.timing",
		say: (e) => vr[String(e.stage || "")] ? { was: `${z(e.role)} hat den Abschnitt „${yr(e.stage)}“ beendet.` } : { was: `${z(e.role)} hat einen Arbeitsschritt beendet.` }
	},
	{
		test: (e) => e === "orchestrator.adjust",
		say: () => ({ was: "Die Fabrik hat die Einteilung angepasst, damit der Auftrag weiterläuft." })
	},
	{
		test: (e) => e.endsWith(".persistent"),
		say: (e, t) => ({ was: `${z(e.role || t.split(".")[0].replace(/_/g, "-"))} ist als fester Platz besetzt.` })
	},
	{
		test: (e) => e === "legacy.team" || e === "gitqa.team",
		say: (e) => ({ was: `Das feste Team ist mit ${hr(e.agents, "Rolle", "Rollen")} besetzt.` })
	},
	{
		test: (e) => e === "legacy.job",
		say: (e) => ({ was: `${z(e.role)} hat einen Auftrag aus dem alten Stand übernommen.` })
	},
	{
		test: (e) => e === "contract.resolve_error",
		say: (e) => ({
			was: `${z(e.role)} hat ein Ergebnis abgegeben, das sich nicht prüfen ließ.`,
			dann: "Lass die Rolle das Ergebnis erneut abgeben."
		})
	},
	{
		test: (e) => e === "debug.listen",
		say: () => ({
			was: "Die Werkstatt hat eine zusätzliche Ansicht für die Fehlersuche geöffnet.",
			warum: "Sie zeigt nur Namen und Zustände, niemals Werte."
		})
	},
	{
		test: (e) => e === "debug.listen_error",
		say: () => ({
			was: "Die zusätzliche Ansicht für die Fehlersuche konnte nicht öffnen.",
			dann: "Prüfe die Einstellungen und starte die Werkstatt neu."
		})
	},
	{
		test: (e) => e === "gacha.pull",
		say: (e) => ({
			was: `Eine Karte aus dem Kartenpool wurde gezogen${e.cardName ? " " + pr(e.cardName) : ""}.`,
			warum: "Der Zug stammt aus Coins, die aus abgeschlossenen Aufträgen entstanden sind."
		})
	}
], Or = "Ein Vorgang ohne Beschreibung ist eingetroffen; die Aufzeichnung nennt weder Auslöser noch Folge.";
function kr(e = {}) {
	let t = e.payload && typeof e.payload == "object" ? e.payload : e, n = String(e.type || ""), r = Dr.find((e) => e.test(n)), i = r && r.say(t, n) || {}, a = fr(i.was);
	return a ? {
		was: a,
		warum: fr(i.warum),
		dann: fr(i.dann),
		gap: !1
	} : {
		was: Or,
		warum: "",
		dann: "",
		gap: !0
	};
}
function Ar(e = {}) {
	let t = kr(e);
	return [
		t.was,
		t.warum,
		t.dann
	].filter(Boolean).join(" ");
}
var jr = Object.freeze([
	"null",
	"eins",
	"zwei",
	"drei",
	"vier",
	"fünf",
	"sechs",
	"sieben",
	"acht",
	"neun",
	"zehn",
	"elf",
	"zwölf"
]), Mr = (e) => {
	let t = Math.trunc(Number(e) || 0);
	return t >= 0 && t < jr.length ? jr[t] : String(t);
}, Nr = [
	/\b(undefined|null|NaN)\b/i,
	/[—–]/,
	/·/,
	/[{}[\]]/,
	/\b(job|thread|agent|session|mission|release|escalation)-\w+/i,
	/\b[a-z]{2,}-\d{2}\b/i,
	/\b\d{2,5}\s?(ms|px|B)\b/,
	/\b(Session|Token|Worker|Gate|JSON|API|DB|Port|Hash|Exit|Commit|Merge|Deploy)\b/,
	/\b[A-Z]{3,}\b/,
	/\.(json|mjs|cjs|js|ts|tsx|md|txt|html|css|lock|yml|yaml|toml)\b/i,
	/\d+\s*×\s*\d+/,
	/\//,
	/:/,
	/\bhttps?\b/i
];
function Pr(e) {
	let t = fr(e).replace(/„[^“]*“/g, " ");
	return t ? Nr.some((e) => e.test(t)) : !1;
}
function Fr(e) {
	let t = fr(e), n = [], r = t.match(/(\d+)\s*(?:Teamaufträge|Teamauftraege|Teilaufträge|Aufträge|Auftraege|Pakete|Arbeitspakete|Schritte|Jobs)/i);
	/zerleg|teilt|atomiz|split/i.test(t) ? n.push(r ? `den Plan in ${Mr(r[1])} kleine Pakete geteilt` : "den Plan auf dem Tisch ausgebreitet und geteilt") : r && n.push(`die Arbeit in ${Mr(r[1])} kleine Pakete geteilt`), /fehlt|ENOENT|nicht gefunden|missing|existiert nicht|no such/i.test(t) && n.push("ein Blatt liegt noch nicht auf dem Tisch");
	let i = t.match(/(\d+)\s*\/\s*(\d+)/);
	if (i && Number(i[2]) > 0) {
		let e = Number(i[1]) / Number(i[2]);
		n.push(e >= .6 ? "die meisten Schritte kennen ihren Platz" : "einige Schritte suchen noch ihren Platz");
	} else /offen|open/i.test(t) && n.push("ein paar offene Punkte warten noch am Tisch");
	return n;
}
var Ir = (e) => e.join(", ");
function Lr(e, t = "") {
	let n = fr(e);
	if (!n) return fr(t);
	if (!Pr(n)) return n;
	let r = Ir(Fr(n));
	if (!r) return fr(t);
	let i = r.charAt(0).toUpperCase() + r.slice(1);
	return /[.!?]$/.test(i) ? i : `${i}.`;
}
Object.freeze({
	orchestrator: {
		title: "Gildenmeister",
		toolNoun: "Leitstab",
		roomVerb: "koordiniert"
	},
	"department-manager": {
		title: "Sektor-Vogt",
		toolNoun: "Sektor-Tafel",
		roomVerb: "steuert"
	},
	"team-lead": {
		title: "Taktik-Hauptmann",
		toolNoun: "Marschplan",
		roomVerb: "taktet"
	},
	thinker: {
		title: "Runen-Denker",
		toolNoun: "Architektur-Karte",
		roomVerb: "durchdenkt"
	},
	atomizer: {
		title: "Werkstück-Teiler",
		toolNoun: "Trennkeil",
		roomVerb: "schneidet"
	},
	editor: {
		title: "Code-Schmied",
		toolNoun: "Amboss",
		roomVerb: "schmiedet"
	},
	crosscheck: {
		title: "Prüf-Klinge",
		toolNoun: "Prüfmaß",
		roomVerb: "durchleuchtet"
	},
	"static-analyst": {
		title: "Siegel-Wächter",
		toolNoun: "Prüfsiegel",
		roomVerb: "prüft"
	},
	"test-agent": {
		title: "Prüf-Gefährte",
		toolNoun: "Prüfstand",
		roomVerb: "verifiziert"
	},
	"red-team": {
		title: "Schatten-Späher",
		toolNoun: "Schwachstellen-Linse",
		roomVerb: "sondiert"
	},
	harden: {
		title: "Bollwerk-Schmied",
		toolNoun: "Schutzwall",
		roomVerb: "härtet"
	},
	compress: {
		title: "Sieb-Meister",
		toolNoun: "Feinsieb",
		roomVerb: "verdichtet"
	},
	distill: {
		title: "Alchemist",
		toolNoun: "Destille",
		roomVerb: "destilliert"
	}
});
var Rr = 2e3, zr = 4e3, Br = 12e3;
function Vr(e) {
	let t = String(e || "").length;
	return Math.max(zr, Math.min(Br, Rr + t * 60));
}
function Hr(e) {
	let t = String(e ?? ""), n = 0;
	for (let e of t) n = n * 31 + e.charCodeAt(0) >>> 0;
	return n;
}
var Ur = /* @__PURE__ */ new Set([
	"board.comment",
	"board.post",
	"board.answered",
	"job.delegated"
]);
function Wr(e) {
	for (let t of [
		"body",
		"text",
		"content",
		"summary",
		"stage",
		"task",
		"status"
	]) {
		let n = e?.[t];
		if (typeof n != "string" || !n.trim()) continue;
		let r = Lr(n.trim(), "");
		if (r) return r;
	}
	return "";
}
function Gr(e) {
	let t = [], n = Array.isArray(e?.threads) ? e.threads : [];
	for (let e of n) (Array.isArray(e?.comments) ? e.comments : []).forEach((n, r) => {
		let i = Wr(n);
		if (!i) return;
		let a = Date.parse(n?.at || n?.createdAt || e?.updatedAt || "");
		t.push({
			key: "board:" + (e?.id || "") + ":" + (n?.id || r) + ":" + Hr(i),
			role: String(n?.author || n?.role || ""),
			to: String(e?.role || ""),
			text: i,
			at: Number.isFinite(a) ? a : null
		});
	});
	return t;
}
function Kr(e) {
	let t = [];
	for (let n of e || []) {
		let e = String(n?.type || "");
		if (!Ur.has(e)) continue;
		let r = n?.data || n?.payload || n || {}, i = Ar({
			type: e,
			payload: r
		}) || Wr(r);
		if (!i) continue;
		let a = Date.parse(n?.t || r?.at || "");
		t.push({
			key: "event:" + (n?.id ?? Hr(e + "|" + i)),
			role: String(r?.role || r?.author || n?.role || ""),
			to: String(r?.to || ""),
			text: i,
			at: Number.isFinite(a) ? a : null
		});
	}
	return t;
}
function qr(e) {
	let t = [];
	for (let n of e?.statuses || []) {
		let e = Wr({
			summary: n?.summary,
			text: n?.summary
		});
		e && t.push({
			key: "status:" + (n.agentId || n.role || "") + ":" + Hr(e),
			role: String(n.role || ""),
			to: "",
			text: e,
			at: null
		});
	}
	if (t.length) return t;
	for (let n of e?.agents || []) {
		let e = Wr({
			summary: n?.summary,
			text: n?.summary
		});
		e && t.push({
			key: "status:" + (n.id || n.role || "") + ":" + Hr(e),
			role: String(n.role || ""),
			to: "",
			text: e,
			at: null
		});
	}
	return t;
}
var Jr = Object.freeze({
	running: "job.start",
	claimed: "job.start",
	queued: "job.queued",
	waiting: "job.waiting",
	complete: "job.end",
	done: "job.end",
	failed: "job.end",
	blocked: "job.end",
	cancelled: "job.end"
});
function Yr(e) {
	let t = [], n = [...Array.isArray(e?.jobs) ? e.jobs : []].sort((e, t) => String(t.createdAt || "").localeCompare(String(e.createdAt || "")));
	for (let e of n.slice(0, 3)) {
		let n = Jr[String(e.state || "")] || "";
		if (!n) continue;
		let r = Ar({
			type: n,
			payload: {
				role: e.role,
				status: e.state,
				exit: e.exit,
				task: e.task
			}
		});
		r && !r.includes("ohne Beschreibung") && t.push({
			key: "job:" + (e.id || "") + ":" + Hr(r),
			role: String(e.role || ""),
			to: "",
			text: r,
			at: null
		});
	}
	return t;
}
function Xr(e) {
	return String(e.role || e.name || "");
}
function Zr(e, t) {
	for (let n = 1; n <= e.length; n += 1) {
		let r = e[(t + n) % e.length];
		if (Xr(r) && Xr(r) !== Xr(e[t])) return r;
	}
	return null;
}
function Qr(e, t, n) {
	let r = String(e.role || ""), i = Zr(t, n)?.role || (e.to && e.to !== r ? e.to : ""), a = r ? M(r) : "Bühne";
	return {
		id: "line:" + Hr(r + "|" + e.text),
		at: e.at,
		role: r,
		speaker: a,
		castName: a,
		castAccent: r ? oe(r) : "",
		text: e.text,
		toRole: i,
		toName: i ? M(i) : "",
		durationMs: Vr(e.text)
	};
}
function $r({ board: e = null, recentEvents: t = [], status: n = null, globalStatus: r = null, idleDialog: i = null, now: a = Date.now() } = {}) {
	let o = Gr(e);
	o.push(...Kr(t)), o.length || o.push(...Yr(n)), o.length || o.push(...Yr(r)), o.length || o.push(...qr(n)), o.length || o.push(...qr(r)), !o.length && i?.text && o.push({
		key: "idle:" + (i.key || Hr(i.text)),
		role: "",
		name: i.speaker,
		to: "",
		text: String(i.text),
		at: null
	});
	let s = [], c = /* @__PURE__ */ new Set();
	for (let e of o) {
		if (e.at && a - e.at > 18e4) continue;
		let t = e.role + "|" + e.text;
		c.has(t) || (c.add(t), s.push(e));
	}
	if (!s.length) return [];
	s.every((e) => e.at) && s.sort((e, t) => e.at - t.at);
	let l = [];
	for (let e of s) {
		let t = l[l.length - 1], n = t?.[t.length - 1], r = e.at && n?.at ? e.at - n.at : null;
		!t || r === null || r > 9e4 ? l.push([e]) : t.push(e);
	}
	let u = [];
	for (let e of l) {
		let t = e.slice(-6);
		t.forEach((e, n) => {
			let r = Qr(e, t, n);
			u.some((e) => e.id === r.id) || u.push(r);
		});
	}
	return u;
}
// factory/web/neu/VnLeiste.jsx
var ei = {
	laeuft: "arbeitet",
	wartet: "wartet",
	blockiert: "blockiert",
	fehler: "Fehler",
	fertig: "fertig",
	sonstig: "ruht"
};
function ti(e, t) {
	let n = (Array.isArray(e?.jobs) ? e.jobs : []).find((e) => e.role === t);
	return n && ei[N(n.state)] || "ruht";
}
function ni({ board: e, status: t, globalStatus: n = null, recentEvents: r = [], waitingJob: i = null, onOpenAgent: a, onChoice: o, reduced: s = !1 }) {
	let c = (0, _.useMemo)(() => $r({
		board: e,
		recentEvents: r,
		status: t,
		globalStatus: n
	}), [
		e,
		r,
		t,
		n
	]), [l, u] = (0, _.useState)(0), [d, f] = (0, _.useState)(() => /* @__PURE__ */ new Set()), p = (0, _.useRef)(null);
	(0, _.useEffect)(() => {
		if (!c.length) return;
		let e = c.filter((e) => !d.has(e.id));
		e.length && (f((t) => new Set([...t, ...e.map((e) => e.id)].slice(-500))), u((e) => Math.min(e, Math.max(0, c.length - 1))));
	}, [c, d]);
	let m = c[Math.min(l, Math.max(0, c.length - 1))] || null;
	if ((0, _.useEffect)(() => {
		if (m && !s) return clearTimeout(p.current), p.current = setTimeout(() => {
			u((e) => (e + 1) % Math.max(1, c.length));
		}, m.durationMs || Vr(m.text)), () => clearTimeout(p.current);
	}, [
		m,
		c.length,
		s
	]), !m) return null;
	let h = m.castAccent || (m.role ? oe(m.role) : ""), g = m.role ? j(m.role) : null, v = m.role ? ti(t, m.role) : "";
	return /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-vn",
		"aria-label": "Dialog der Bühne",
		"aria-live": "polite",
		children: [
			/* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-vn-accent",
				style: { background: h || "var(--signal)" },
				"aria-hidden": "true"
			}),
			g ? /* @__PURE__ */ (0, R.jsx)("button", {
				type: "button",
				className: "n-vn-portrait",
				onClick: () => a?.(m.role),
				"aria-label": m.speaker + " öffnen, Charakter-Karte",
				children: /* @__PURE__ */ (0, R.jsx)("img", {
					src: g,
					alt: "",
					width: 64,
					height: 64,
					loading: "lazy",
					decoding: "async"
				})
			}) : /* @__PURE__ */ (0, R.jsx)("span", {
				className: "n-vn-portrait",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-vn-body",
				children: [
					/* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-vn-head",
						children: [
							/* @__PURE__ */ (0, R.jsx)("b", {
								style: { color: h || void 0 },
								children: m.speaker
							}),
							v ? /* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-vn-state",
								children: v
							}) : null,
							m.toName ? /* @__PURE__ */ (0, R.jsxs)("span", {
								className: "n-vn-to",
								children: ["an ", m.toName]
							}) : null,
							/* @__PURE__ */ (0, R.jsxs)("span", {
								className: "n-vn-count",
								children: [
									l + 1,
									"/",
									c.length
								]
							})
						]
					}),
					/* @__PURE__ */ (0, R.jsx)("p", {
						className: "n-vn-text",
						children: m.text
					}),
					/* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-vn-choices",
						children: [
							i ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-primary",
								onClick: () => o?.("Ja, so umsetzen."),
								children: "Ja, so umsetzen"
							}), /* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-ghost",
								onClick: () => o?.("Nein, bitte anders: "),
								children: "Nein, anders"
							})] }) : null,
							m.role ? /* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-ghost",
								onClick: () => a?.(m.role),
								children: "Karte öffnen"
							}) : null,
							c.length > 1 ? /* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-ghost",
								onClick: () => u((e) => (e + 1) % c.length),
								children: "Nächster Satz"
							}) : null
						]
					})
				]
			})
		]
	});
}
// factory/web/neu/FxLayer.jsx
function ri({ animations: e = [], reduced: t = !1, lowPower: n = !1 }) {
	let [r, i] = (0, _.useState)(null);
	if (t || n) return null;
	let a = e.filter((e) => e.fx && !e.cancelledAt && e.motion !== "static");
	return a.length ? /* @__PURE__ */ (0, R.jsx)("div", {
		className: "n-fx",
		"aria-hidden": "true",
		children: a.map((e) => {
			let t = Yn(e.fx.kind);
			if (!t) return null;
			let n = Number.isFinite(e.durationMs) && e.durationMs > 0 ? e.durationMs : 620;
			return r === t.src ? /* @__PURE__ */ (0, R.jsx)(_.Fragment, { children: [
				-32,
				-18,
				-6,
				8,
				20,
				34
			].map((t, r) => /* @__PURE__ */ (0, R.jsx)("i", { style: {
				left: `calc(50% + ${t}%)`,
				"--fx-color": e.fx.color,
				"--fx-x": t + "px",
				animationDelay: r * 60 + "ms",
				animationDuration: n + "ms"
			} }, e.eventId + r)) }, e.eventId) : /* @__PURE__ */ (0, R.jsx)("img", {
				className: "n-fx-img n-fx-" + e.fx.kind,
				src: t.src,
				alt: "",
				draggable: !1,
				style: {
					"--fx-color": e.fx.color,
					"--fx-duration": n + "ms"
				},
				onError: () => i(t.src)
			}, e.eventId);
		})
	}) : null;
}
// factory/web/neu/StageBubbles.jsx
function ii({ animations: e = [] }) {
	let t = e.filter((e) => e.bubble && e.text && !e.cancelledAt).slice().sort((e, t) => t.priority - e.priority || t.startedAt - e.startedAt).slice(0, 2);
	return t.length ? /* @__PURE__ */ (0, R.jsx)("div", {
		className: "n-bubbles",
		"aria-live": "polite",
		children: t.map((e) => /* @__PURE__ */ (0, R.jsxs)("div", {
			className: "n-bubble",
			"data-agent": e.target,
			"data-event-class": e.class,
			children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e.target }), /* @__PURE__ */ (0, R.jsx)("span", { children: String(e.text).slice(0, 140) })]
		}, e.eventId))
	}) : null;
}
// factory/web/neu/Scene.jsx
var ai = {
	laeuft: "s-work",
	wartet: "s-wait",
	blockiert: "s-blocked",
	fehler: "s-failed",
	fertig: "s-done"
}, oi = {
	laeuft: "⚙",
	wartet: "⏳",
	blockiert: "!",
	fehler: "✕",
	fertig: "✓",
	sonstig: "·"
}, si = {
	laeuft: "arbeitet",
	wartet: "wartet",
	blockiert: "blockiert",
	fehler: "Fehler",
	fertig: "fertig",
	sonstig: "ruht"
};
function ci(e) {
	let t = N(e.state);
	return {
		group: t,
		symbol: oi[t],
		word: si[t],
		tone: t
	};
}
function li(e) {
	let t = Array.isArray(e?.jobs) ? e.jobs : [], n = /* @__PURE__ */ new Set(), r = [], i = (e) => {
		let t = e.role || "unbekannt", i = M(t);
		if (n.has(i)) return;
		n.add(i);
		let a = ci(e);
		r.push({
			role: t,
			name: M(t),
			state: a,
			startedAt: e.startedAt || null,
			task: String(e.task || "").slice(0, 48)
		});
	};
	for (let e of t.filter((e) => N(e.state) === "laeuft")) i(e);
	for (let e of t.filter((e) => N(e.state) === "wartet" || N(e.state) === "blockiert")) i(e);
	for (let e of t.filter((e) => N(e.state) === "fertig" || N(e.state) === "fehler")) i(e);
	for (let t of e?.agents || []) {
		let e = M(t.role);
		n.has(e) || (n.add(e), r.push({
			role: t.role,
			name: e,
			state: {
				group: "idle",
				symbol: "·",
				word: "ruht"
			},
			task: ""
		}));
	}
	return r;
}
function ui({ status: e, animations: t = [], scheduler: n, enter: r = !1, reduced: i = !1, lowPower: a = !1, board: o = null, globalStatus: s = null, waitingJob: c = null, onChoice: l, onOpenAgent: u, onNavigate: d, selectedJobId: f = void 0, onSelectJob: p = null }) {
	let m = (0, _.useMemo)(() => li(e), [e]), h = Array.isArray(e?.jobs) ? e.jobs : [], [g, v] = (0, _.useState)(null), [y, b] = (0, _.useState)(null), [x, S] = (0, _.useState)(null), ee = (0, _.useCallback)((e) => {
		b(null), v(e || null), p?.(e?.kind === "quest" && String(e.id || "").startsWith("job-") ? e.id.slice(4) : null);
	}, [p]), C = (0, _.useCallback)((e) => {
		v(null), b(e || null), p?.(null);
	}, [p]), w = (0, _.useMemo)(() => {
		try {
			return Cn(e).nodes || [];
		} catch {
			return [];
		}
	}, [e]);
	(0, _.useEffect)(() => {
		if (f === void 0) return;
		if (!f) {
			g?.kind === "quest" && v(null);
			return;
		}
		let e = "job-" + f;
		if (g?.id === e) return;
		let t = w.find((t) => t.id === e);
		t && (v(t), b(null));
	}, [f, w]);
	let te = (0, _.useMemo)(() => {
		let t = /* @__PURE__ */ new Set(), n = [];
		for (let r of e?.agents || []) {
			let e = M(r.role);
			t.has(e) || (t.add(e), n.push({
				role: r.role,
				name: e,
				team: r.team || "ohne Team"
			}));
		}
		return n;
	}, [e]), T = h.filter((e) => N(e.state) === "laeuft"), E = h.filter((e) => N(e.state) === "wartet").slice(0, 3), D = h.filter((e) => N(e.state) === "blockiert" || N(e.state) === "fehler").slice(0, 2), O = T.length, ne = [...h].filter((e) => e.finishedAt || N(e.state) === "laeuft").sort((e, t) => String(t.finishedAt || t.startedAt || "").localeCompare(String(e.finishedAt || e.startedAt || ""))).slice(0, 6), re = e && (Number(e.queue) || 0) > 0, ie = t.filter((e) => !e.cancelledAt), k = ie.find((e) => e.class === "skill.fused"), A = ie.find((e) => e.class === "skill.upgraded" || e.class === "progression.level_up");
	return /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-scene" + (O ? " is-live" : "") + (r ? " enter" : ""),
		"aria-label": "Bühne",
		children: [
			/* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-scene-veil",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-spotlight",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-floor",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-fx-layer n-fx-vignette",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-fx-layer n-fx-dust",
				"aria-hidden": "true"
			}),
			k ? /* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-fx-layer n-fx-scanlines",
				style: { animationDuration: Math.max(1, Number(k.durationMs) || 900) + "ms" },
				"aria-hidden": "true"
			}) : null,
			A ? /* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-fx-layer n-fx-bloom",
				style: { animationDuration: Math.max(1, Number(A.durationMs) || 900) + "ms" },
				"aria-hidden": "true"
			}) : null,
			/* @__PURE__ */ (0, R.jsx)(ri, {
				animations: t,
				reduced: i,
				lowPower: a
			}),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-scene-head",
				children: [/* @__PURE__ */ (0, R.jsx)("span", {
					className: "n-scene-title",
					children: /* @__PURE__ */ (0, R.jsx)("small", { children: O === 1 ? "1 Auftrag läuft" : O + " Aufträge laufen" })
				}), /* @__PURE__ */ (0, R.jsxs)("span", {
					className: "n-scene-live" + (O ? "" : " is-idle"),
					children: [
						/* @__PURE__ */ (0, R.jsx)("i", { "aria-hidden": "true" }),
						"Bühne · ",
						O ? "läuft" : re ? "Takt" : "ruht"
					]
				})]
			}),
			/* @__PURE__ */ (0, R.jsx)(cr, {
				status: e,
				selectedId: g?.id ?? null,
				selectedEdgeId: y ? y.id || y.from + y.to : null,
				onStats: S,
				scheduler: n,
				reduced: i,
				lowPower: a,
				onSelect: ee,
				onSelectEdge: C
			}),
			/* @__PURE__ */ (0, R.jsx)(ii, { animations: t }),
			g ? /* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-canvas-card n-select-card",
				role: "status",
				children: [
					/* @__PURE__ */ (0, R.jsx)("b", { children: g.label }),
					/* @__PURE__ */ (0, R.jsxs)("span", { children: [
						g.kind === "quest" ? "Auftrag" : g.kind === "guild" ? "Gilde" : "Figur",
						" · ",
						g.stateWord
					] }),
					g.task ? /* @__PURE__ */ (0, R.jsx)("p", { children: String(g.task).slice(0, 140) }) : null,
					/* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-chips",
						children: [
							g.kind === "figure" && g.role ? /* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-primary",
								onClick: () => u?.(g.role),
								children: "Charakter-Karte öffnen"
							}) : null,
							g.kind === "quest" ? /* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-primary",
								onClick: () => d?.("quests"),
								children: "In Quests öffnen"
							}) : null,
							g.kind === "guild" ? te.filter((e) => e.team === g.label).slice(0, 6).map((e) => /* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-ghost",
								onClick: () => u?.(e.role),
								children: e.name
							}, e.role)) : null
						]
					})
				]
			}) : null,
			y ? /* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-canvas-card n-select-card n-edge-card",
				role: "status",
				children: [
					/* @__PURE__ */ (0, R.jsxs)("b", { children: ["Kante · ", y.meaning] }),
					/* @__PURE__ */ (0, R.jsxs)("span", { children: [
						"Von ",
						y.fromLabel,
						" nach ",
						y.toLabel
					] }),
					/* @__PURE__ */ (0, R.jsx)("p", { children: y.flow ? "Datenfluss aktiv: der verbundene Auftrag arbeitet gerade." : "Kein Datenfluss: ruhige Linie, der Auftrag wartet, ruht oder ist fertig." })
				]
			}) : null,
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-roster",
				"aria-label": "Figuren im Dienst",
				children: [m.map((e) => /* @__PURE__ */ (0, R.jsxs)("button", {
					type: "button",
					className: "n-roster-card " + (ai[e.state.group] || "s-idle"),
					onClick: () => u?.(e.role),
					"aria-label": e.name + " öffnen, Zustand " + e.state.word,
					children: [/* @__PURE__ */ (0, R.jsx)("img", {
						src: Pn(e.role, e.state.group),
						alt: "",
						width: 42,
						height: 42,
						loading: "lazy",
						decoding: "async"
					}), /* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-roster-meta",
						children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e.name }), /* @__PURE__ */ (0, R.jsxs)("small", { children: [
							e.role,
							" · ",
							e.state.word,
							e.state.group === "laeuft" && xn(e.startedAt) ? " · " + xn(e.startedAt) : ""
						] })]
					})]
				}, e.name)), ne.length ? /* @__PURE__ */ (0, R.jsx)("div", {
					className: "n-flow",
					"aria-label": "Letzte Ereignisse",
					children: ne.map((e) => /* @__PURE__ */ (0, R.jsxs)("p", { children: [
						rt(e.finishedAt || e.startedAt) || "",
						" ",
						M(e.role),
						" ",
						nt(e.state),
						" — ",
						String(e.task || "").slice(0, 44)
					] }, e.id))
				}) : null]
			}),
			/* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-legend",
				"aria-label": "Figuren auf der Bühne",
				children: m.length ? m.map((e) => /* @__PURE__ */ (0, R.jsx)("li", { children: /* @__PURE__ */ (0, R.jsxs)("button", {
					type: "button",
					className: "n-legend-item " + (ai[e.state.group] || "s-idle"),
					onClick: (t) => u?.(e.role),
					"aria-label": e.name + " öffnen, Zustand " + e.state.word,
					children: [
						/* @__PURE__ */ (0, R.jsx)("span", {
							"aria-hidden": "true",
							children: e.state.symbol
						}),
						/* @__PURE__ */ (0, R.jsx)("b", { children: e.name }),
						/* @__PURE__ */ (0, R.jsxs)("span", { children: [e.state.word, e.state.group === "laeuft" && xn(e.startedAt) ? " · " + xn(e.startedAt) : ""] })
					]
				}) }, e.name)) : /* @__PURE__ */ (0, R.jsx)("li", {
					className: "n-empty",
					children: "Keine Figur gemeldet. Die Bühne erfindet niemanden."
				})
			}),
			x?.fps ? /* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-fps",
				"aria-label": "Bildrate " + x.fps + " Bilder je Sekunde",
				children: [x.fps, " FPS"]
			}) : null,
			/* @__PURE__ */ (0, R.jsx)(ni, {
				board: o,
				status: e,
				globalStatus: s,
				waitingJob: c,
				onChoice: l,
				onOpenAgent: u,
				reduced: i
			}),
			E.length || D.length || T.length ? /* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-quests",
				children: [
					T.slice(0, 1).map((e) => /* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-quest is-run",
						children: [
							/* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-quest-rank",
								children: "▶"
							}),
							/* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-quest-text",
								children: String(e.task || "Auftragstext fehlt")
							}),
							/* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-quest-state",
								children: nt(e.state)
							})
						]
					}, e.id)),
					E.map((e, t) => /* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-quest",
						children: [
							/* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-quest-rank",
								children: t + 1
							}),
							/* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-quest-text",
								children: String(e.task || "Auftragstext fehlt")
							}),
							/* @__PURE__ */ (0, R.jsxs)("span", {
								className: "n-quest-state",
								children: [M(e.role), " · wartet"]
							})
						]
					}, e.id)),
					D.map((e) => /* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-quest is-bad",
						children: [
							/* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-quest-rank",
								children: "!"
							}),
							/* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-quest-text",
								children: String(e.task || "Auftragstext fehlt")
							}),
							/* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-quest-state",
								children: nt(e.state)
							})
						]
					}, e.id))
				]
			}) : null
		]
	});
}
// factory/web/neu/Queue.jsx
function di({ job: e, rank: t, selected: n = !1, onSelect: r = null }) {
	let i = e.taskTruncated === !0, a = he(e), [o, s] = (0, _.useState)(i ? "" : String(e.task || "")), [c, l] = (0, _.useState)(i ? null : String(e.task || "")), [u, d] = (0, _.useState)(i), [f, p] = (0, _.useState)(Number(e.priority || 0)), [m, h] = (0, _.useState)(!1), [g, v] = (0, _.useState)(null), [y, b] = (0, _.useState)(!1);
	(0, _.useEffect)(() => {
		if (!i) return;
		let t = !0;
		return Be(e.id).then((e) => {
			if (!t) return;
			let n = String(e?.job?.task ?? e?.task ?? "");
			l(n), s(n), d(!1);
		}).catch((e) => {
			t && (d(!1), v({
				tone: "bad",
				text: "Vollen Auftrag nicht geladen (" + e.message + ") — Text-Edit bleibt gesperrt."
			}));
		}), () => {
			t = !1;
		};
	}, [e.id, i]);
	let x = async (e, t) => {
		h(!0), v(null);
		try {
			await e(), v({
				tone: "ok",
				text: t
			});
		} catch (e) {
			v({
				tone: "bad",
				text: e.message
			});
		}
		h(!1);
	}, S = (t) => {
		let n = Math.max(-100, Math.min(100, f + t));
		p(n), x(() => We(e.id, n), "Priorität " + n + " gespeichert — der Scheduler liest sie beim nächsten Claim.");
	};
	return /* @__PURE__ */ (0, R.jsxs)("li", {
		className: "n-quest-row" + (n ? " is-selected" : ""),
		children: [
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-quest-head",
				onClick: () => r?.(n ? null : e.id),
				title: "Auftrag in der Bühne hervorheben",
				children: [
					/* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-rank-badge",
						children: ["#", t]
					}),
					/* @__PURE__ */ (0, R.jsx)("b", { children: M(e.role) }),
					/* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-tone" + (a.tone ? " n-tone-" + a.tone : ""),
						children: [
							a.symbol,
							" ",
							a.label
						]
					}),
					/* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-prio",
						children: [
							"Priorität ",
							f,
							" · seit ",
							rt(e.createdAt) || "unbekannt"
						]
					})
				]
			}),
			/* @__PURE__ */ (0, R.jsx)("label", {
				className: "n-sr",
				htmlFor: "n-text-" + e.id,
				children: "Auftragstext"
			}),
			/* @__PURE__ */ (0, R.jsx)("textarea", {
				id: "n-text-" + e.id,
				value: o,
				rows: 2,
				maxLength: 8e3,
				disabled: c === null,
				onChange: (e) => s(e.target.value)
			}),
			i && u ? /* @__PURE__ */ (0, R.jsx)("small", { children: "Lade vollen Auftrag …" }) : null,
			i && !u && c !== null ? /* @__PURE__ */ (0, R.jsxs)("small", { children: [
				"Volle Länge ",
				c.length,
				" Zeichen — die Listen-Vorschau war gekürzt."
			] }) : null,
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-row",
				children: [/* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-primary",
					disabled: m || u || c === null || o.trim().length < 3 || o.trim() === String(c || "").trim(),
					onClick: () => x(() => Ge(e.id, o.trim()), "Text gespeichert — der Agent liest ihn beim Start."),
					children: "Text speichern"
				}), /* @__PURE__ */ (0, R.jsxs)("div", {
					className: "n-chips",
					children: [
						/* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost",
							disabled: m,
							onClick: () => S(10),
							children: "▲ wichtiger"
						}),
						/* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost",
							disabled: m,
							onClick: () => S(-10),
							children: "▼ später"
						}),
						/* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost",
							disabled: m,
							onClick: () => {
								y ? (b(!1), x(() => qe(e.id, "In der Übersicht abgebrochen"), "Abbruch gesendet — der Lauf stoppt an der Runtime.")) : b(!0);
							},
							children: y ? "Wirklich abbrechen?" : "Abbrechen"
						})
					]
				})]
			}),
			g ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-note n-note-" + g.tone,
				role: "status",
				children: g.text
			}) : null
		]
	});
}
function fi({ job: e, reason: t, selected: n = !1, onSelect: r = null }) {
	let [i, a] = (0, _.useState)(!1), [o, s] = (0, _.useState)(!1), [c, l] = (0, _.useState)(null), [u, d] = (0, _.useState)(!1), f = String(e.task || "Auftragstext fehlt"), p = he(e), m = N(e.state), h = async (e, t) => {
		s(!0), l(null);
		try {
			await e(), l({
				tone: "ok",
				text: t
			});
		} catch (e) {
			l({
				tone: "bad",
				text: e.message
			});
		}
		s(!1);
	}, g = e.error ? "Grund: " + String(e.error).slice(0, 160) : null, v = e.state === "complete_with_errors" ? "Fehlerhaft abgeschlossen — die Fortsetzung der Fabrik übernimmt offene Arbeit." : {
		laeuft: "Nächster Schritt: Antwort des Agenten abwarten.",
		fertig: "Abgeschlossen — kein weiterer Schritt.",
		blockiert: "Wartet auf Antwort oder Eingriff.",
		fehler: "Gescheitert — ein erneuter Versuch ist möglich."
	}[m] || "Kein nächster Schritt bekannt.", y = Date.parse(e.startedAt || e.createdAt || ""), b = Number.isFinite(y) ? Math.max(0, Math.floor((Date.now() - y) / 1e3)) : null, x = (m === "laeuft" || m === "blockiert") && b !== null ? (m === "laeuft" ? "läuft" : "blockiert") + " seit " + Math.floor(b / 60) + ":" + String(b % 60).padStart(2, "0") + " · gestartet " + (rt(e.startedAt || e.createdAt) || "unbekannt") : null;
	return /* @__PURE__ */ (0, R.jsxs)("li", {
		className: "n-quest-row is-locked" + (n ? " is-selected" : ""),
		children: [
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-quest-head",
				onClick: () => r?.(n ? null : e.id),
				title: "Auftrag in der Bühne hervorheben",
				children: [
					/* @__PURE__ */ (0, R.jsx)("span", {
						className: "n-tone",
						"aria-hidden": "true",
						children: "🔒"
					}),
					/* @__PURE__ */ (0, R.jsx)("b", { children: M(e.role) }),
					/* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-tone" + (p.tone ? " n-tone-" + p.tone : ""),
						children: [
							p.symbol,
							" ",
							p.label
						]
					})
				]
			}),
			/* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-locked-text",
				children: f.length > 200 ? f.slice(0, 200).trimEnd() + "…" : f
			}),
			/* @__PURE__ */ (0, R.jsxs)("small", { children: [t, " — der Text bleibt unveränderlich; Steuern läuft über die Knöpfe."] }),
			x ? /* @__PURE__ */ (0, R.jsx)("small", {
				className: "n-run-elapsed",
				children: x
			}) : null,
			g ? /* @__PURE__ */ (0, R.jsx)("small", {
				className: "n-run-reason",
				children: g
			}) : null,
			/* @__PURE__ */ (0, R.jsx)("small", { children: v }),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-row",
				children: [
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost",
						"aria-expanded": i,
						onClick: () => a((e) => !e),
						children: i ? "Details schließen" : "Job-Details"
					}),
					m === "laeuft" ? /* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost",
						disabled: o,
						onClick: () => {
							u ? (d(!1), h(() => qe(e.id, "In der Übersicht abgebrochen"), "Abbruch gesendet — der Lauf stoppt an der Runtime.")) : d(!0);
						},
						children: u ? "Wirklich abbrechen?" : "Abbrechen"
					}) : null,
					m === "fehler" && e.state !== "complete_with_errors" || m === "blockiert" ? /* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost",
						disabled: o,
						onClick: () => h(async () => {
							let t = await Be(e.id), n = t?.job || t || {};
							return He({
								role: n.role || e.role,
								task: String(n.task || ""),
								...n.context ? { context: n.context } : {},
								...n.acceptance ? { acceptance: n.acceptance } : {},
								...n.sessionId ? { sessionId: n.sessionId } : e.sessionId ? { sessionId: e.sessionId } : {},
								...n.workspace ? { workspace: n.workspace } : {},
								...n.missionId ? {
									missionId: n.missionId,
									revision: n.revision
								} : {},
								...n.repoId ? { repoId: n.repoId } : {},
								...n.model ? { model: n.model } : e.model ? { model: e.model } : {},
								...Number.isFinite(Number(n.priority)) ? { priority: Number(n.priority) } : {},
								replacesJobId: e.id
							});
						}, "Erneuter Versuch eingereiht — er erscheint oben unter Wartend."),
						children: "Erneut versuchen"
					}) : null
				]
			}),
			c ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-note n-note-" + c.tone,
				role: "status",
				children: c.text
			}) : null,
			i ? /* @__PURE__ */ (0, R.jsx)(pi, { jobId: e.id }) : null
		]
	});
}
function pi({ jobId: e }) {
	let [t, n] = (0, _.useState)(null), [r, i] = (0, _.useState)(null);
	if ((0, _.useEffect)(() => {
		let t = !0;
		return Be(e).then((e) => {
			t && n(e?.job || e);
		}).catch((e) => {
			t && i(e.message);
		}), () => {
			t = !1;
		};
	}, [e]), r) return /* @__PURE__ */ (0, R.jsxs)("p", {
		className: "n-note n-note-bad",
		role: "status",
		children: ["Details nicht ladbar: ", r]
	});
	if (!t) return /* @__PURE__ */ (0, R.jsx)("p", {
		className: "n-empty",
		children: "Lade Job-Details …"
	});
	let a = Array.isArray(t.activatedSkills) ? t.activatedSkills : [], o = Array.isArray(t.steps) ? t.steps : [], s = t.attempts && typeof t.attempts == "object" ? t.attempts : null, c = Array.isArray(t.children) ? t.children : [], l = t.startedAt ? Date.parse(t.startedAt) : NaN, u = t.finishedAt ? Date.parse(t.finishedAt) : NaN, d = Number.isFinite(l) && Number.isFinite(u) && u >= l ? Math.round((u - l) / 1e3) : null, f = typeof t.usage?.totalTokens == "number" ? t.usage.totalTokens : typeof t.usage?.tokens == "number" ? t.usage.tokens : typeof t.tokens == "number" ? t.tokens : null;
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-job-detail",
		"aria-label": "Job-Details " + String(e).slice(-10),
		children: [
			/* @__PURE__ */ (0, R.jsxs)("dl", { children: [
				/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Status" }), /* @__PURE__ */ (0, R.jsxs)("dd", { children: [nt(t.state), t.exit !== null && t.exit !== void 0 ? " · Exit " + t.exit : ""] })] }),
				/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Agent" }), /* @__PURE__ */ (0, R.jsxs)("dd", { children: [M(t.role), t.agentId ? /* @__PURE__ */ (0, R.jsxs)("span", {
					title: String(t.agentId),
					children: [" · ", String(t.agentId).slice(-6)]
				}) : ""] })] }),
				/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Provider / Modell" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: [t.provider, t.model].filter(Boolean).join(" · ") || "unbekannt" })] }),
				/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Zeitraum" }), /* @__PURE__ */ (0, R.jsxs)("dd", { children: [
					rt(t.startedAt) || t.startedAt || "unbekannt",
					" → ",
					rt(t.finishedAt) || t.finishedAt || "läuft noch",
					d === null ? "" : " · " + d + " s"
				] })] }),
				/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Tokens" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: f === null ? "unbekannt" : f })] }),
				t.parentId ? /* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Eltern-Job" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: String(t.parentId).slice(-10) })] }) : null
			] }),
			/* @__PURE__ */ (0, R.jsxs)("p", { children: [
				/* @__PURE__ */ (0, R.jsx)("b", { children: "Zeitleiste" }),
				" ",
				/* @__PURE__ */ (0, R.jsx)("small", { children: "Werkzeugschritte der Runtime (Lesen, Ändern, Shell)" })
			] }),
			o.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-card-evidence",
				children: o.map((e, t) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
					e.kind,
					" · ",
					e.tool || "Werkzeug",
					e.ziel ? " → " + e.ziel : "",
					" · ",
					e.ok ? "ok" : "fehlerhaft",
					" · ",
					rt(e.at) || "Zeit unbekannt"
				] }, t))
			}) : /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-card-note",
				children: "Keine Werkzeugschritte für diesen Job aufgezeichnet (reine Modellantwort oder älterer Bestand)."
			}),
			s && (s.replaces || s.continuations) ? /* @__PURE__ */ (0, R.jsxs)("p", { children: [
				"Versuche: ",
				s.replaces ? "Fortsetzung von …" + String(s.replaces).slice(-6) : "Erstversuch",
				s.continuations ? " · " + s.continuations + " Fortsetzung(en)" : ""
			] }) : null,
			/* @__PURE__ */ (0, R.jsxs)("p", { children: [
				/* @__PURE__ */ (0, R.jsx)("b", { children: "Auftrag" }),
				" ",
				/* @__PURE__ */ (0, R.jsx)("small", { children: "voller Text aus dem Detail" })
			] }),
			/* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-locked-text",
				children: t.task || "Auftragstext fehlt"
			}),
			t.contractError ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: ["Vertrag: ", String(t.contractError).slice(0, 200)]
			}) : null,
			t.error ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: ["Fehler: ", String(t.error).slice(0, 200)]
			}) : null,
			/* @__PURE__ */ (0, R.jsxs)("p", { children: [
				/* @__PURE__ */ (0, R.jsx)("b", { children: "Kind-Jobs" }),
				" ",
				/* @__PURE__ */ (0, R.jsx)("small", { children: "Workflow-Schritte" })
			] }),
			c.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-card-evidence",
				children: c.map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
					M(e.role),
					" · ",
					nt(e.state),
					" · Exit ",
					e.exit ?? "unbekannt",
					" · ",
					String(e.id || "").slice(-10)
				] }, e.id))
			}) : /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-card-note",
				children: "Keine Kind-Jobs gemeldet."
			}),
			/* @__PURE__ */ (0, R.jsx)("p", { children: /* @__PURE__ */ (0, R.jsx)("b", { children: "Aktivierte Skills" }) }),
			a.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-card-evidence",
				children: a.map((e, t) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
					e.icon ? e.icon + " " : "",
					e.skillName || "Skill unbekannt",
					" · Stufe ",
					e.level ?? "unbekannt",
					e.domainLabel ? " · " + e.domainLabel : ""
				] }, e.id || t))
			}) : /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-card-note",
				children: "Keine Skills für diesen Job aktiviert gemeldet."
			}),
			typeof t.resultPreview == "string" && t.resultPreview.trim() ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsxs)("p", { children: [
				/* @__PURE__ */ (0, R.jsx)("b", { children: "Ergebnis-Auszug" }),
				" ",
				/* @__PURE__ */ (0, R.jsx)("small", { children: "aus der Runtime" })
			] }), /* @__PURE__ */ (0, R.jsx)("pre", { children: t.resultPreview.slice(0, 900) })] }) : null
		]
	});
}
function mi({ status: e, selectedJobId: t = null, onSelectJob: n = null, onNavigate: r = null }) {
	let i = (0, _.useMemo)(() => Array.isArray(e?.jobs) ? e.jobs : [], [e]), a = (0, _.useMemo)(() => {
		let e = {
			wartet: [],
			laeuft: [],
			fertig: [],
			blockiert: [],
			fehler: []
		};
		for (let t of i) e[N(t.state)]?.push(t);
		return e.wartet.sort((e, t) => Number(t.priority || 0) - Number(e.priority || 0) || String(e.createdAt).localeCompare(String(t.createdAt))), e;
	}, [i]);
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-view",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("section", {
				className: "n-card",
				children: [
					/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Quests ", /* @__PURE__ */ (0, R.jsxs)("small", { children: [a.wartet.length, " wartend, bedienbar"] })] }),
					e?.jobsCapped ? /* @__PURE__ */ (0, R.jsxs)("p", {
						className: "n-note",
						children: [
							"Liste gekappt: neueste ",
							e.jobs?.length ?? 0,
							" von ",
							e.jobsTotal ?? "unbekannt",
							" Jobs — ältere Arbeit kann laufen, ist hier aber nicht sichtbar."
						]
					}) : null,
					a.wartet.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
						className: "n-queue",
						children: a.wartet.map((e, r) => /* @__PURE__ */ (0, R.jsx)(di, {
							job: e,
							rank: r + 1,
							selected: e.id === t,
							onSelect: n
						}, e.id))
					}) : /* @__PURE__ */ (0, R.jsxs)("p", {
						className: "n-empty",
						children: ["Nichts wartet. ", r ? /* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost",
							onClick: () => r("chat"),
							children: "Zum Chat — dort entstehen neue Aufträge"
						}) : "Neue Aufträge entstehen im Chat."]
					})
				]
			}),
			a.laeuft.length ? /* @__PURE__ */ (0, R.jsxs)("section", {
				className: "n-card",
				children: [/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["In Arbeit ", /* @__PURE__ */ (0, R.jsx)("small", { children: "beobachtbar · abbrechbar" })] }), /* @__PURE__ */ (0, R.jsx)("ul", {
					className: "n-queue",
					children: a.laeuft.map((e) => /* @__PURE__ */ (0, R.jsx)(fi, {
						job: e,
						reason: "läuft gerade",
						selected: e.id === t,
						onSelect: n
					}, e.id))
				})]
			}) : null,
			a.blockiert.length + a.fehler.length ? /* @__PURE__ */ (0, R.jsxs)("section", {
				className: "n-card",
				children: [/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Blockiert & gescheitert ", /* @__PURE__ */ (0, R.jsx)("small", { children: "erneut versuchbar — zuerst hier schauen" })] }), /* @__PURE__ */ (0, R.jsxs)("ul", {
					className: "n-queue",
					children: [a.blockiert.map((e) => /* @__PURE__ */ (0, R.jsx)(fi, {
						job: e,
						reason: "blockiert",
						selected: e.id === t,
						onSelect: n
					}, e.id)), a.fehler.map((e) => /* @__PURE__ */ (0, R.jsx)(fi, {
						job: e,
						reason: "gescheitert",
						selected: e.id === t,
						onSelect: n
					}, e.id))]
				})]
			}) : null,
			a.fertig.length ? /* @__PURE__ */ (0, R.jsxs)("section", {
				className: "n-card",
				children: [/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Fertig ", /* @__PURE__ */ (0, R.jsx)("small", { children: "abgeschlossen" })] }), /* @__PURE__ */ (0, R.jsx)("ul", {
					className: "n-queue",
					children: a.fertig.map((e) => /* @__PURE__ */ (0, R.jsx)(fi, {
						job: e,
						reason: "fertig",
						selected: e.id === t,
						onSelect: n
					}, e.id))
				})]
			}) : null
		]
	});
}
// factory/web/neu/Missions.jsx
function hi({ vote: e }) {
	let t = e.role || "unbekannt", n = e.vote || e.value || "abstain", r = n === "approve" ? "Ja" : n === "reject" ? "Nein" : "Enthaltung", i = n === "approve" ? "✓" : n === "reject" ? "✕" : "·";
	return /* @__PURE__ */ (0, R.jsxs)("li", {
		className: "n-vote is-" + n,
		children: [/* @__PURE__ */ (0, R.jsx)("img", {
			src: j(t),
			alt: "",
			width: 36,
			height: 36,
			loading: "lazy",
			decoding: "async"
		}), /* @__PURE__ */ (0, R.jsxs)("div", { children: [
			/* @__PURE__ */ (0, R.jsx)("b", { children: M(t) }),
			/* @__PURE__ */ (0, R.jsxs)("span", { children: [
				i,
				" ",
				r
			] }),
			e.reason ? /* @__PURE__ */ (0, R.jsx)("p", { children: String(e.reason).slice(0, 160) }) : null
		] })]
	});
}
function gi({ mission: e, battle: t, onChanged: n }) {
	let [r, i] = (0, _.useState)(!1), [a, o] = (0, _.useState)(null), s = t?.status || "unbekannt", c = Array.isArray(t?.vote?.ballots) ? t.vote.ballots : Array.isArray(t?.votes) ? t.votes : [], l = Array.isArray(t?.protocol?.questions) ? t.protocol.questions : Array.isArray(t?.questions) ? t.questions : [], u = (0, _.useCallback)(async (e) => {
		i(!0), o(null);
		try {
			await et(t.id, e), o({
				tone: "ok",
				text: e === "approve" ? "Freigegeben — die Mission startet." : e === "veto" ? "Veto gesetzt — die Mission startet nicht." : "Battle wieder geöffnet."
			}), n?.();
		} catch (e) {
			o({
				tone: "bad",
				text: "Nicht möglich: " + e.message
			});
		}
		i(!1);
	}, [t?.id, n]);
	return /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-card n-battle",
		"aria-label": "Battle",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Battle ", /* @__PURE__ */ (0, R.jsxs)("small", { children: [
				e.title || e.id,
				" · ",
				s
			] })] }),
			l.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-battle-qs",
				children: l.slice(0, 4).map((e, t) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
					/* @__PURE__ */ (0, R.jsxs)("b", { children: ["Frage ", t + 1] }),
					/* @__PURE__ */ (0, R.jsx)("p", { children: String(e.text || e.title || "Fragetext fehlt").slice(0, 200) }),
					e.status ? /* @__PURE__ */ (0, R.jsxs)("small", { children: [
						e.status === "agreement" ? "Einigkeit" : "Differenz",
						" · ",
						e.n ?? "?",
						"/",
						e.of ?? "?"
					] }) : null
				] }, e.key || e.id || t))
			}) : /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-empty",
				children: "Keine Fragen im Battle gemeldet."
			}),
			c.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-votes",
				children: c.map((e, t) => /* @__PURE__ */ (0, R.jsx)(hi, { vote: e }, e.role || t))
			}) : /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-empty",
				children: "Noch keine Stimme. Das Panel stimmt ab, dann entscheidest du."
			}),
			/* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-row",
				children: s === "awaiting_approval" ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-primary",
					disabled: r,
					onClick: () => u("approve"),
					children: "Freigeben"
				}), /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-ghost",
					disabled: r,
					onClick: () => u("veto"),
					children: "Veto"
				})] }) : /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-ghost",
					disabled: r,
					onClick: () => u("reopen"),
					children: "Erneut öffnen"
				})
			}),
			a ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-note n-note-" + a.tone,
				role: "status",
				children: a.text
			}) : null
		]
	});
}
function _i({ missionId: e, onChanged: t }) {
	let [n, r] = (0, _.useState)(null), [i, a] = (0, _.useState)(null), [o, s] = (0, _.useState)(!1), [c, l] = (0, _.useState)(null), u = (0, _.useCallback)(async () => {
		try {
			r(await Ze(e)), a(null);
		} catch (e) {
			a(e.message);
		}
	}, [e]);
	(0, _.useEffect)(() => {
		u();
	}, [u]);
	let d = async () => {
		s(!0), l(null);
		try {
			await Qe(e), l({
				tone: "ok",
				text: "Fortgesetzt — die wartende Stufe wird neu eingereiht."
			}), await u(), t?.();
		} catch (e) {
			l({
				tone: "bad",
				text: "Fortsetzen nicht möglich: " + e.message
			});
		}
		s(!1);
	};
	if (i) return /* @__PURE__ */ (0, R.jsxs)("p", {
		className: "n-note n-note-bad",
		role: "status",
		children: ["Missionsdetails nicht ladbar: ", i]
	});
	if (!n) return /* @__PURE__ */ (0, R.jsx)("p", {
		className: "n-empty",
		children: "Lade Missions-Details …"
	});
	let f = Array.isArray(n.stages) ? n.stages : [], p = Array.isArray(n.reports) ? n.reports : [];
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-job-detail",
		"aria-label": "Missions-Details",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("dl", { children: [
				/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Status" }), /* @__PURE__ */ (0, R.jsxs)("dd", { children: [nt(n.state), n.stage ? " · Stufe " + n.stage : ""] })] }),
				/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Ziel" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: String(n.goal || "Kein Ziel gemeldet").slice(0, 220) })] }),
				/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Form" }), /* @__PURE__ */ (0, R.jsxs)("dd", { children: [n.workShape || "unbekannt", n.stageIndex !== null && n.stageIndex !== void 0 ? " · Schritt " + (n.stageIndex + 1) + " von " + f.length : ""] })] }),
				/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Fortschritt" }), /* @__PURE__ */ (0, R.jsxs)("dd", { children: [
					f.filter((e) => e.state === "complete" || e.state === "done").length,
					" von ",
					f.length,
					" Stufen fertig",
					f.length ? "" : " (keine Stufen gemeldet)"
				] })] })
			] }),
			/* @__PURE__ */ (0, R.jsxs)("p", { children: [
				/* @__PURE__ */ (0, R.jsx)("b", { children: "Stufen" }),
				" ",
				/* @__PURE__ */ (0, R.jsx)("small", { children: "Workflow-Schritte der Mission" })
			] }),
			f.length ? /* @__PURE__ */ (0, R.jsx)("ol", {
				className: "n-card-evidence",
				children: f.map((e, t) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
					/* @__PURE__ */ (0, R.jsx)("b", { children: e.stage || "Stufe " + (t + 1) }),
					" · ",
					nt(e.state),
					e.jobId ? " · Job " + String(e.jobId).slice(-10) : "",
					typeof e.durationMs == "number" && ![
						"running",
						"pending",
						"queued"
					].includes(e.state) ? " · " + (e.durationMs >= 1e3 ? (e.durationMs / 1e3).toFixed(1) + " s" : e.durationMs + " ms") : "",
					e.error ? " · Fehler: " + String(e.error).slice(0, 120) : ""
				] }, e.stage || t))
			}) : /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-card-note",
				children: "Keine Stufen gemeldet."
			}),
			p.length ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsx)("p", { children: /* @__PURE__ */ (0, R.jsx)("b", { children: "Berichte" }) }), /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-card-evidence",
				children: p.slice(0, 6).map((e, t) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
					rt(e.createdAt || e.at) || "",
					" ",
					e.stage ? e.stage + " · " : "",
					e.source ? e.source + " · " : "",
					String(e.body || e.text || e.report || e.summary || "Bericht ohne Text").slice(0, 180)
				] }, e.id || t))
			})] }) : null,
			/* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-row",
				children: n.state === "blocked" ? /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-primary",
					disabled: o,
					onClick: d,
					children: o ? "Setze fort …" : "Mission fortsetzen"
				}) : c ? null : /* @__PURE__ */ (0, R.jsxs)("span", {
					className: "n-note n-note-wait",
					children: [
						"Fortsetzen ist möglich, sobald die Mission blockiert ist (aktuell: ",
						nt(n.state),
						")."
					]
				})
			}),
			c ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-note n-note-" + c.tone,
				role: "status",
				children: c.text
			}) : null
		]
	});
}
function vi() {
	let [e, t] = (0, _.useState)(null), [n, r] = (0, _.useState)(null), [i, a] = (0, _.useState)(null), [o, s] = (0, _.useState)(null), [c, l] = (0, _.useState)(null), [u, d] = (0, _.useState)(null), f = (0, _.useCallback)(async () => {
		try {
			let e = await Xe();
			t(Array.isArray(e?.missions) ? e.missions : []), r(null);
		} catch (e) {
			r(e.message);
		}
	}, []);
	(0, _.useEffect)(() => {
		f();
	}, [f]);
	let p = (0, _.useCallback)(async (e) => {
		s(e), a(null), l(null);
		try {
			a(await $e(e.id));
		} catch (e) {
			l(e.message);
		}
	}, []);
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-view",
		children: [/* @__PURE__ */ (0, R.jsxs)("section", {
			className: "n-card",
			children: [
				/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Missionen ", /* @__PURE__ */ (0, R.jsx)("small", { children: e === null ? "lädt …" : e.length + " gemeldet" })] }),
				n ? /* @__PURE__ */ (0, R.jsxs)("p", {
					className: "n-note n-note-bad",
					role: "status",
					children: ["Missionen nicht lesbar: ", n]
				}) : null,
				e && !e.length ? /* @__PURE__ */ (0, R.jsx)("p", {
					className: "n-empty",
					children: "Keine Mission gemeldet. Eine Mission entsteht aus einem Auftrag im Chat mit Katalog — oder sie bleibt aus, ehrlich statt erfunden."
				}) : null,
				e?.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
					className: "n-threads",
					children: e.map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
						/* @__PURE__ */ (0, R.jsx)("b", { children: e.title || e.id }),
						/* @__PURE__ */ (0, R.jsxs)("small", { children: [
							e.status || "Status unbekannt",
							" · ",
							rt(e.createdAt) || "Zeit unbekannt"
						] }),
						/* @__PURE__ */ (0, R.jsxs)("div", {
							className: "n-row",
							children: [/* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-ghost",
								onClick: () => p(e),
								children: "Battle ansehen"
							}), /* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-ghost",
								"aria-expanded": u === e.id,
								onClick: () => d((t) => t === e.id ? null : e.id),
								children: u === e.id ? "Details schließen" : "Missions-Details"
							})]
						}),
						u === e.id ? /* @__PURE__ */ (0, R.jsx)(_i, {
							missionId: e.id,
							onChanged: f
						}) : null
					] }, e.id))
				}) : null
			]
		}), o ? i ? /* @__PURE__ */ (0, R.jsx)(gi, {
			mission: o,
			battle: i,
			onChanged: () => p(o)
		}) : /* @__PURE__ */ (0, R.jsx)("p", {
			className: "n-note n-note-wait",
			role: "status",
			children: c ? "Kein Battle zu dieser Mission: " + c : "Battle wird geladen …"
		}) : null]
	});
}
// factory/web/neu/Figures.jsx
var yi = {
	laeuft: "arbeitet",
	wartet: "wartet",
	blockiert: "blockiert",
	fehler: "Fehler",
	fertig: "fertig",
	sonstig: "unbekannt",
	idle: "ruht"
};
function bi(e) {
	let t = e?.roles, n = [], r = /* @__PURE__ */ new Set();
	if (t && typeof t == "object") for (let [e, i] of Object.entries(t)) {
		let t = i?.role || e, a = M(t);
		r.has(a) || (r.add(a), n.push({
			key: e,
			role: t,
			xp: i?.xp,
			level: i?.level,
			next: i?.nextThreshold,
			pool: i?.skillPool || null
		}));
	}
	return n;
}
function xi({ pool: e }) {
	let t = Array.isArray(e?.skills) ? e.skills : [];
	return t.length ? /* @__PURE__ */ (0, R.jsx)("div", {
		className: "n-skills",
		children: t.map((e) => /* @__PURE__ */ (0, R.jsxs)("span", {
			className: "n-skill",
			children: [
				e.icon ? e.icon + " " : "",
				e.name,
				" · Lv.",
				e.level ?? "unbekannt",
				!e.effect && !e.description && !e.summary ? " · wirkungslos" : ""
			]
		}, e.id || e.skillKey || e.name))
	}) : /* @__PURE__ */ (0, R.jsx)("p", {
		className: "n-empty",
		children: "Noch keine Fähigkeit. Sie entsteht aus echter Arbeit."
	});
}
function Si({ row: e, job: t, onOpenAgent: n }) {
	let r = e.level ?? null, i = e.xp ?? null, a = e.next ?? null, o = r !== null && a !== null && a > 0 && i !== null ? Math.min(100, Math.round(i / a * 100)) : null, s = yi[t ? N(t.state) : "idle"] || "unbekannt", c = M(e.role);
	return /* @__PURE__ */ (0, R.jsx)("li", { children: /* @__PURE__ */ (0, R.jsxs)("button", {
		type: "button",
		className: "n-figcard",
		style: { "--fig-accent": oe(e.role) },
		onClick: () => n?.(e.role),
		"aria-label": c + " öffnen: Charakter-Karte, Lore, Bilder und Direkt-Chat. Zustand " + s,
		children: [/* @__PURE__ */ (0, R.jsx)("img", {
			src: j(e.role),
			alt: "",
			width: 54,
			height: 54,
			loading: "lazy",
			decoding: "async"
		}), /* @__PURE__ */ (0, R.jsxs)("div", { children: [
			/* @__PURE__ */ (0, R.jsx)("b", { children: c }),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-figrole",
				children: [
					e.role,
					" · ",
					s,
					" · Karte öffnen"
				]
			}),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-xp",
				children: [/* @__PURE__ */ (0, R.jsx)("div", {
					className: "n-xp-bar",
					role: "img",
					"aria-label": r === null ? "Erfahrung unbekannt" : "Erfahrung " + i + " von " + a,
					children: /* @__PURE__ */ (0, R.jsx)("i", { style: { width: (o ?? 0) + "%" } })
				}), /* @__PURE__ */ (0, R.jsxs)("div", {
					className: "n-xp-line",
					children: [/* @__PURE__ */ (0, R.jsx)("span", { children: r === null ? "Level unbekannt" : "Level " + r }), /* @__PURE__ */ (0, R.jsx)("span", { children: i === null || a === null ? "Erfahrung unbekannt" : i + " / " + a + " XP" })]
				})]
			}),
			/* @__PURE__ */ (0, R.jsx)(xi, { pool: e.pool }),
			t ? /* @__PURE__ */ (0, R.jsx)("p", { children: (() => {
				let e = String(t.task || "Auftragstext fehlt");
				return e.length > 120 ? e.slice(0, 120).trimEnd() + "…" : e;
			})() }) : null
		] })]
	}) });
}
function Ci({ status: e, progression: t, agents: n, onOpenAgent: r }) {
	let i = (0, _.useMemo)(() => bi(t), [t]), a = Array.isArray(e?.jobs) ? e.jobs : [], o = (e) => a.find((t) => k(t.role) === k(e) && N(t.state) !== "fertig" && N(t.state) !== "fehler"), s = (e?.agents || []).length ? e.agents : Array.isArray(n?.agents) ? n.agents : Array.isArray(n) ? n : [], c = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Map(), t = /* @__PURE__ */ new Set();
		for (let n of s) {
			let r = M(n.role);
			if (t.has(r)) continue;
			t.add(r);
			let i = n.team || "ohne Team";
			e.has(i) || e.set(i, []), e.get(i).push({
				role: n.role,
				name: r
			});
		}
		return [...e.entries()];
	}, [e]);
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-view",
		children: [/* @__PURE__ */ (0, R.jsxs)("section", {
			className: "n-card",
			children: [/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Figuren ", /* @__PURE__ */ (0, R.jsx)("small", { children: i.length ? i.length + " mit Fortschritt" : "kein Fortschritt gemeldet" })] }), i.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-cards",
				children: i.map((e) => /* @__PURE__ */ (0, R.jsx)(Si, {
					row: e,
					job: o(e.role),
					onOpenAgent: r
				}, e.key))
			}) : /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-empty",
				children: "Die Runtime meldet noch keinen Fortschritt. Er entsteht aus abgeschlossenen Aufträgen."
			})]
		}), /* @__PURE__ */ (0, R.jsxs)("section", {
			className: "n-card",
			children: [/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Gilde ", /* @__PURE__ */ (0, R.jsx)("small", { children: c.length ? c.length + " Teams" : "kein Team gemeldet" })] }), c.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-threads",
				children: c.map(([e, t]) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
					/* @__PURE__ */ (0, R.jsx)("b", { children: e }),
					/* @__PURE__ */ (0, R.jsxs)("small", { children: [t.length, " Figuren"] }),
					/* @__PURE__ */ (0, R.jsx)("div", {
						className: "n-skills",
						children: t.map((e) => /* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-member-chip",
							onClick: () => r?.(e.role),
							"aria-label": e.name + " öffnen, Charakter-Karte",
							children: e.name
						}, e.role))
					})
				] }, e))
			}) : /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-empty",
				children: "Keine Teamzuordnung in den Daten."
			})]
		})]
	});
}
// factory/web/neu/Fusion.jsx
function wi(e) {
	let t = e?.roles, n = [];
	if (t && typeof t == "object") for (let [e, r] of Object.entries(t)) {
		let t = r?.skillPool;
		t && n.push({
			key: e,
			role: r?.role || e,
			agentId: t.agentId || null,
			pool: t
		});
	}
	return n;
}
var Ti = (e) => e == null ? "unbekannt" : String(e), Ei = (e, t) => e.find((e) => e.name === t)?.level;
function Di({ candidate: e, agentId: t, role: n = null, skills: r = [], onDone: i }) {
	let [a, o] = (0, _.useState)("idle"), [s, c] = (0, _.useState)(null), [l, u] = (0, _.useState)(null), d = e.resultingLevel !== null && e.resultingLevel !== void 0;
	return /* @__PURE__ */ (0, R.jsxs)("li", {
		className: "n-fusion" + (a === "fusing" ? " is-fusing" : "") + (a === "fused" ? " is-fused" : ""),
		children: [
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-fusion-pair",
				children: [
					/* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-fusion-side",
						children: [
							/* @__PURE__ */ (0, R.jsx)("span", { children: "Vorher" }),
							/* @__PURE__ */ (0, R.jsx)("b", { children: (e.sourceNames || []).join(" + ") || "unbekannt" }),
							/* @__PURE__ */ (0, R.jsxs)("small", { children: [
								"Stufe ",
								(e.sourceLevels || (e.sourceNames || []).map((e) => Ei(r, e))).map(Ti).join(" + "),
								" · ",
								"Kraft ",
								(e.sourcePowers || []).map(Ti).join(" + ")
							] })
						]
					}),
					/* @__PURE__ */ (0, R.jsx)("div", {
						className: "n-fusion-arrow",
						"aria-hidden": "true",
						children: "→"
					}),
					/* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-fusion-side is-after",
						children: [
							/* @__PURE__ */ (0, R.jsx)("span", { children: "Nachher" }),
							/* @__PURE__ */ (0, R.jsxs)("b", { children: [
								e.targetIcon || "◆",
								" ",
								e.targetName || "unbekannt"
							] }),
							/* @__PURE__ */ (0, R.jsxs)("small", { children: [
								"Stufe ",
								Ti(e.resultingLevel),
								" · Kraft ",
								Ti(e.resultingPower),
								" · ",
								Ti(e.freedSlots),
								" Platz frei"
							] })
						]
					})
				]
			}),
			/* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-fusion-reason",
				children: [e.reason || "Kein Grund genannt.", e.isRedundant ? " (Redundanz)" : ""]
			}),
			/* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-fusion-reason",
				children: "Preis: die Quell-Skills gehen in der Fusion auf — keine Coins in dieser Runtime."
			}),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-row",
				children: [
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-primary",
						disabled: a === "fusing" || a === "fused" || !d,
						onClick: async () => {
							if (!t) c("Agent-Kennung fehlt im Snapshot"), o("error");
							else {
								o("fusing"), c(null);
								try {
									let r = await Je(t, e.skillIds);
									u(r), o("fused"), i({
										candidate: e,
										result: r,
										role: n
									});
								} catch (e) {
									c(e.message), o("error");
								}
							}
						},
						children: a === "fusing" ? "Fusion läuft …" : a === "fused" ? "Verschmolzen" : "Fusion auslösen"
					}),
					d ? null : /* @__PURE__ */ (0, R.jsx)("span", {
						className: "n-note n-note-wait",
						children: "Ergebnis unbekannt — keine Fusion ohne sichtbaren Unterschied."
					}),
					a === "fused" && l ? /* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-note n-note-ok",
						role: "status",
						children: [
							"✓ ",
							l.skill?.name || e.targetName,
							" · Lv.",
							Ti(l.skill?.level)
						]
					}) : null
				]
			}),
			s ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: ["Fusion abgelehnt: ", s]
			}) : null
		]
	});
}
function Oi({ progression: e, loading: t, error: n, onFused: r }) {
	let i = (0, _.useMemo)(() => wi(e), [e]), [a, o] = (0, _.useState)([]);
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-view",
		children: [/* @__PURE__ */ (0, R.jsxs)("section", {
			className: "n-card",
			children: [
				/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Fusion ", /* @__PURE__ */ (0, R.jsx)("small", { children: "Unterschied vor dem Auslösen" })] }),
				n ? /* @__PURE__ */ (0, R.jsxs)("p", {
					className: "n-note n-note-bad",
					role: "status",
					children: ["Progression nicht lesbar: ", n]
				}) : null,
				t ? /* @__PURE__ */ (0, R.jsx)("p", {
					className: "n-empty",
					children: "Lade Skill-Pools …"
				}) : null,
				!t && !i.length ? /* @__PURE__ */ (0, R.jsx)("p", {
					className: "n-empty",
					children: "Keine Skill-Pools in dieser Laufzeit. Ohne echte Fähigkeiten gibt es keinen Fusionsunterschied zu zeigen."
				}) : null,
				i.map((e) => /* @__PURE__ */ (0, R.jsxs)("div", {
					className: "n-pool",
					children: [/* @__PURE__ */ (0, R.jsxs)("h3", { children: [
						e.role,
						" ",
						/* @__PURE__ */ (0, R.jsxs)("small", { children: [
							Ti(e.pool.used),
							" / ",
							Ti(e.pool.capacity),
							" Plätze · ",
							e.pool.fusionReady ? "Fusion möglich" : "Fusion noch nicht möglich"
						] })
					] }), (e.pool.fusionCandidates || []).length ? /* @__PURE__ */ (0, R.jsx)("ul", {
						className: "n-queue",
						children: e.pool.fusionCandidates.map((t) => /* @__PURE__ */ (0, R.jsx)(Di, {
							candidate: t,
							agentId: e.agentId,
							role: e.role,
							skills: e.pool.skills || [],
							onDone: (e) => {
								o((t) => [...t, e]), r?.(e);
							}
						}, e.key + ":" + t.id))
					}) : /* @__PURE__ */ (0, R.jsx)("p", {
						className: "n-empty",
						children: "Keine passenden Paare. Für eine Fusion braucht die Figur zwei Fähigkeiten aus verschiedenen Bereichen."
					})]
				}, e.key))
			]
		}), /* @__PURE__ */ (0, R.jsxs)("section", {
			className: "n-card",
			children: [/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Eingetreten ", /* @__PURE__ */ (0, R.jsxs)("small", { children: [a.length, " in dieser Sitzung"] })] }), a.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-done-list",
				children: a.map((e, t) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e.result?.skill?.name || e.candidate.targetName }), /* @__PURE__ */ (0, R.jsxs)("span", { children: [
					" Stufe ",
					Ti(e.result?.skill?.level),
					" · aus ",
					(e.candidate.sourceNames || []).join(" + ")
				] })] }, t))
			}) : /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-empty",
				children: "Noch keine Fusion in dieser Sitzung ausgelöst."
			})]
		})]
	});
}
// factory/web/neu/Forum.jsx
function ki({ board: e, forum: t, sessionId: n }) {
	let [r, i] = (0, _.useState)(""), [a, o] = (0, _.useState)(!1), [s, c] = (0, _.useState)(null), l = Array.isArray(e.data?.threads) ? e.data.threads : [], u = Array.isArray(t.data?.posts) ? t.data.posts : [];
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-view",
		children: [/* @__PURE__ */ (0, R.jsxs)("section", {
			className: "n-card",
			children: [
				/* @__PURE__ */ (0, R.jsxs)("h2", { children: ["Forum ", /* @__PURE__ */ (0, R.jsxs)("small", { children: [
					l.length,
					" Fäden · ",
					u.length,
					" Chronik-Beiträge"
				] })] }),
				e.error ? /* @__PURE__ */ (0, R.jsxs)("p", {
					className: "n-note n-note-bad",
					role: "status",
					children: ["Forum nicht lesbar: ", e.error]
				}) : null,
				l.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
					className: "n-threads",
					children: l.slice(0, 8).map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
						/* @__PURE__ */ (0, R.jsx)("b", { children: e.title || "ohne Titel" }),
						/* @__PURE__ */ (0, R.jsxs)("small", { children: [
							e.author ? e.author + " · " : "",
							e.status === "open" ? "offen" : "geschlossen",
							" · ",
							(e.comments || []).length,
							" Beiträge · ",
							rt(e.createdAt) || "Zeit unbekannt"
						] }),
						(e.comments || []).length ? /* @__PURE__ */ (0, R.jsxs)("ul", {
							className: "n-thread-comments",
							children: [(e.comments || []).slice(-5).map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [/* @__PURE__ */ (0, R.jsxs)("small", { children: [
								e.author || "System",
								" · ",
								rt(e.createdAt) || "Zeit unbekannt"
							] }), /* @__PURE__ */ (0, R.jsxs)("p", { children: [String(e.body || "").slice(0, 400), String(e.body || "").length > 400 ? "…" : ""] })] }, e.id || e.createdAt)), (e.comments || []).length > 5 ? /* @__PURE__ */ (0, R.jsx)("li", { children: /* @__PURE__ */ (0, R.jsxs)("small", { children: [
								"… +",
								(e.comments || []).length - 5,
								" ältere Beiträge"
							] }) }) : null]
						}) : null
					] }, e.id))
				}) : /* @__PURE__ */ (0, R.jsx)("p", {
					className: "n-empty",
					children: "Noch kein Faden. Schreib den ersten Beitrag unten."
				}),
				u.length ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsx)("h3", { children: "Chronik der Figuren" }), /* @__PURE__ */ (0, R.jsx)("ul", {
					className: "n-threads",
					children: u.slice(0, 6).map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
						/* @__PURE__ */ (0, R.jsxs)("b", { children: [
							e.figure?.name || "Figur unbekannt",
							" ",
							/* @__PURE__ */ (0, R.jsxs)("small", { children: [
								e.figure?.role || "Rolle unbekannt",
								" · ",
								e.kind || "Beitrag"
							] })
						] }),
						/* @__PURE__ */ (0, R.jsx)("small", { children: rt(e.occurredAt) || "Zeit unbekannt" }),
						/* @__PURE__ */ (0, R.jsxs)("p", { children: [String(e.body || "").slice(0, 220), String(e.body || "").length > 220 ? "…" : ""] })
					] }, e.id))
				})] }) : null
			]
		}), /* @__PURE__ */ (0, R.jsxs)("section", {
			className: "n-card",
			children: [
				/* @__PURE__ */ (0, R.jsx)("h2", { children: "Beitrag schreiben" }),
				/* @__PURE__ */ (0, R.jsxs)("form", {
					onSubmit: async (e) => {
						e.preventDefault();
						let t = r.trim();
						if (t && !a) {
							o(!0), c(null);
							try {
								await Ye({
									author: "user",
									role: "main",
									title: t.split("\n")[0].slice(0, 80),
									body: t,
									sessionId: n
								}), i(""), c({
									tone: "ok",
									text: "Beitrag steht im Forum."
								});
							} catch (e) {
								c({
									tone: "bad",
									text: "Nicht gesendet: " + e.message
								});
							}
							o(!1);
						}
					},
					children: [
						/* @__PURE__ */ (0, R.jsx)("label", {
							className: "n-sr",
							htmlFor: "n-forum",
							children: "Beitrag"
						}),
						/* @__PURE__ */ (0, R.jsx)("textarea", {
							id: "n-forum",
							rows: 3,
							value: r,
							maxLength: 4e3,
							placeholder: "Offener Punkt ins Forum",
							onChange: (e) => i(e.target.value)
						}),
						/* @__PURE__ */ (0, R.jsx)("div", {
							className: "n-row",
							children: /* @__PURE__ */ (0, R.jsx)("button", {
								type: "submit",
								className: "n-primary",
								disabled: !r.trim() || a,
								children: a ? "Sendet …" : "Senden"
							})
						})
					]
				}),
				s ? /* @__PURE__ */ (0, R.jsx)("p", {
					className: "n-note n-note-" + s.tone,
					role: "status",
					children: s.text
				}) : null
			]
		})]
	});
}
// factory/shared/gate-policy.mjs
var Ai = Object.freeze([{
	id: "bench-live",
	label: "Live-Benchmark",
	why: "Braucht echte Provider-Schlüssel und Netz. Ohne beides ist die Zahl nicht belastbar."
}, {
	id: "e2e-live",
	label: "Live-Provider-Lauf",
	why: "Prüft echte Modellantworten. Ein Fixture-Lauf ersetzt diesen Nachweis nicht."
}]);
Object.freeze(Ai.map((e) => e.id));
var ji = "Alle Prüfungen blockieren. Nur als experimentell markierte Funktionen dürfen warnen.", Mi = {
	chat: ["/api/status", "/api/progression"],
	quests: ["/api/status"],
	figures: ["/api/progression", "/api/agents"],
	fusion: ["/api/progression"],
	forum: ["/api/board", "/api/forum"]
};
function Ni(e) {
	let t = e?.antwort;
	if (!t) return e?.fehler ? `Fehler: ${e.fehler}` : "keine Antwort";
	if (Array.isArray(t)) return `${t.length} Einträge`;
	let n = [];
	Array.isArray(t.jobs) && n.push(`${t.jobs.length} Jobs`), Array.isArray(t.agents) && n.push(`${t.agents.length} Agenten`), t.swarm && n.push(`${t.swarm.totalXp ?? 0} XP gesamt`);
	let r = t.roles && !Array.isArray(t.roles) ? Object.keys(t.roles).length : 0;
	return r && n.push(`${r} Rolle${r === 1 ? "" : "n"} mit Fortschritt`), n.join(" · ") || "Antwort vorhanden";
}
function Pi() {
	let [e, t] = (0, _.useState)(null), [n, r] = (0, _.useState)(null), [i, a] = (0, _.useState)(null), [o, s] = (0, _.useState)(!1), [c, l] = (0, _.useState)(null);
	return (0, _.useEffect)(() => {
		let e = !0;
		return P("/api/projects/profile").then((n) => {
			e && t(n);
		}).catch((t) => {
			e && l(t.message);
		}), () => {
			e = !1;
		};
	}, []), /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-tech-policy",
		"aria-label": "Projektprofil und Testplan",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("p", { children: [
				/* @__PURE__ */ (0, R.jsx)("b", { children: "Projektprofil." }),
				" ",
				e ? `${e.language} · ${e.frameworks?.length ? e.frameworks.join(", ") : "kein Testframework erkannt"} · Testbefehl: ${e.scripts?.test || "keiner"} · ${e.testFileCount ?? 0} Testdateien · ${e.ciFiles?.length ?? 0} CI-Dateien` : c ? "Profil nicht lesbar" : "Lade Profil …"
			] }),
			c ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: ["Projektprofil: ", c]
			}) : null,
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-row",
				children: [/* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-ghost",
					disabled: o,
					onClick: async () => {
						s(!0), l(null), a(null);
						try {
							r(await P("/api/projects/test-plan", {
								method: "POST",
								body: JSON.stringify({})
							}));
						} catch (e) {
							l(e.message);
						} finally {
							s(!1);
						}
					},
					children: "Testplan aus Änderungen"
				}), /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-primary",
					disabled: o || !n?.id,
					onClick: async () => {
						if (n?.id) {
							s(!0), l(null);
							try {
								a(await P("/api/projects/test-plans/" + encodeURIComponent(n.id) + "/run", {
									method: "POST",
									body: JSON.stringify({})
								}));
							} catch (e) {
								l(e.message);
							} finally {
								s(!1);
							}
						}
					},
					children: o ? "Läuft …" : "Plan ausführen"
				})]
			}),
			n ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note",
				children: [
					"Plan ",
					n.id,
					": Abdeckung ",
					/* @__PURE__ */ (0, R.jsx)("b", { children: n.coverage }),
					" · ",
					n.affectedTests?.length ?? 0,
					" betroffene Tests · ",
					n.unmapped?.length ?? 0,
					" ungemappt · Snapshot ",
					/* @__PURE__ */ (0, R.jsx)("code", { children: n.snapshotHash }),
					n.unmapped?.length ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [" · ungemappt: ", n.unmapped.slice(0, 6).join(", ")] }) : null
				]
			}) : null,
			i ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note",
				role: "status",
				children: [
					"Lauf ",
					i.runId,
					": ",
					/* @__PURE__ */ (0, R.jsx)("b", { children: i.status }),
					" · ",
					(i.results || []).map((e) => e.exitCode === null ? "Fehler" : "Exit " + e.exitCode).join(" · ") || "keine Kommandos"
				]
			}) : null,
			i?.results?.[0]?.stderrTail ? /* @__PURE__ */ (0, R.jsx)("pre", {
				className: "n-tech-raw-pre",
				children: String(i.results[0].stderrTail).slice(-1200)
			}) : null
		]
	});
}
function Fi() {
	let [e, t] = (0, _.useState)([]), [n, r] = (0, _.useState)(""), [i, a] = (0, _.useState)("fast"), [o, s] = (0, _.useState)(!1), [c, l] = (0, _.useState)(!1), [u, d] = (0, _.useState)(null), f = async () => {
		try {
			let e = await P("/api/habits");
			t(e.patterns || []), r(e.warning || ""), d(null);
		} catch (e) {
			d(e.message);
		}
	};
	(0, _.useEffect)(() => {
		f();
	}, []);
	let p = async (e, t) => {
		l(!0), d(null);
		try {
			await P(e, {
				method: "POST",
				body: JSON.stringify(t)
			}), await f();
		} catch (e) {
			d(e.message);
		} finally {
			l(!1);
		}
	};
	return /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-tech-policy",
		"aria-label": "Arbeitsmuster",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("p", { children: [
				/* @__PURE__ */ (0, R.jsx)("b", { children: "Arbeitsmuster." }),
				" ",
				e.length ? `${e.length} Muster · ${e.filter((e) => e.verified).length} verifiziert — Kandidaten sind unverifiziert, bis echte Bestätigungen vorliegen.` : "Noch keine Muster erkannt."
			] }),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-row",
				children: [
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost",
						disabled: c,
						onClick: () => p("/api/habits/precalibrate", {}),
						children: "Precalibration"
					}),
					/* @__PURE__ */ (0, R.jsxs)("label", {
						className: "n-check",
						children: [/* @__PURE__ */ (0, R.jsx)("input", {
							type: "checkbox",
							checked: o,
							onChange: (e) => s(e.target.checked)
						}), "Skillset erlaubt"]
					}),
					/* @__PURE__ */ (0, R.jsxs)("select", {
						"aria-label": "Analyseumfang",
						value: i,
						onChange: (e) => a(e.target.value),
						children: [
							/* @__PURE__ */ (0, R.jsx)("option", {
								value: "fast",
								children: "Fast"
							}),
							/* @__PURE__ */ (0, R.jsx)("option", {
								value: "deep",
								children: "Deep"
							}),
							/* @__PURE__ */ (0, R.jsx)("option", {
								value: "full",
								children: "Full"
							})
						]
					}),
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-primary",
						disabled: c || !o,
						onClick: () => p("/api/habits/skillset", {
							scope: i,
							consent: !0
						}),
						children: "Skillset anlegen"
					})
				]
			}),
			n ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-note",
				children: n
			}) : null,
			u ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: u
			}) : null,
			e.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-ws-list",
				children: e.slice(0, 10).map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e.name }), /* @__PURE__ */ (0, R.jsxs)("span", { children: [
					e.verified ? "verifiziert" : "Kandidat",
					" · ",
					e.source,
					" · ",
					e.ticker.occurrences,
					"× gesehen · Schwelle ",
					e.ticker.effectiveThreshold,
					" · Herkunft ",
					e.provenance?.kind || "unbekannt"
				] })] }), e.verified ? null : /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-ghost",
					disabled: c,
					onClick: () => p("/api/habits/" + encodeURIComponent(e.id) + "/verify", { note: "manuell aus der Technik-Ansicht geprüft" }),
					children: "Verifizieren"
				})] }, e.id))
			}) : null
		]
	});
}
function Ii() {
	let [e, t] = (0, _.useState)(null), [n, r] = (0, _.useState)(!1), [i, a] = (0, _.useState)(null), [o, s] = (0, _.useState)(""), c = async () => {
		try {
			t(await Ie()), a(null);
		} catch (e) {
			a(e.message);
		}
	};
	(0, _.useEffect)(() => {
		c();
	}, []);
	let l = async (e) => {
		r(!0), a(null), s("");
		try {
			return await e();
		} catch (e) {
			return a(e.message), null;
		} finally {
			r(!1);
		}
	}, u = async () => {
		let e = await l(Le);
		e?.url && (window.open(e.url, "_blank", "noopener"), s("Im neuen Fenster GitHub freigeben, danach hier den Status neu laden."));
	}, d = async () => {
		await l(Re) && (s("gh-Sitzung wurde übernommen."), await c());
	}, f = async () => {
		await l(ze) && (s("GitHub-Verbindung getrennt."), await c());
	}, p = Array.isArray(e?.repos) ? e.repos : [];
	return /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-tech-policy",
		"aria-label": "GitHub-Verbindung",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("p", { children: [
				/* @__PURE__ */ (0, R.jsx)("b", { children: "GitHub." }),
				" ",
				!e && !i ? "Verbindungsstand wird gelesen …" : e?.connected ? `Verbunden als ${e.login || "unbekannt"} · ${p.length} verbundene${p.length === 1 ? "s Repo" : " Repos"}.` : e?.configured ? "Nicht verbunden." : "OAuth nicht konfiguriert."
			] }),
			e && !e.connected && !e.configured ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note",
				children: [
					"GITHUB_CLIENT_ID und GITHUB_CLIENT_SECRET fehlen in der Server-Umgebung (factory/.env). OAuth-App unter github.com/settings/developers mit Callback",
					" ",
					/* @__PURE__ */ (0, R.jsx)("code", { children: e.redirectUri }),
					" anlegen und beide Werte eintragen."
				]
			}) : null,
			e && !e.connected && e.gh && !e.gh.available ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note",
				children: [
					"gh ist auf dem Server nicht angemeldet — Import braucht ein ",
					/* @__PURE__ */ (0, R.jsx)("code", { children: "gh auth login" }),
					" im Terminal."
				]
			}) : null,
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-row",
				children: [/* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-ghost",
					disabled: n,
					onClick: () => void c(),
					children: "Status neu laden"
				}), e?.connected ? /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-ghost",
					disabled: n,
					onClick: () => void f(),
					children: "Verbindung trennen"
				}) : /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-primary",
					disabled: n || !e?.configured,
					onClick: () => void u(),
					children: "Mit GitHub verbinden"
				}), /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-ghost",
					disabled: n || !e?.gh?.available,
					onClick: () => void d(),
					children: "gh-Sitzung übernehmen"
				})] })]
			}),
			o ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-note",
				children: o
			}) : null,
			i ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: i
			}) : null
		]
	});
}
function Li() {
	let [e, t] = (0, _.useState)(""), [n, r] = (0, _.useState)(null), [i, a] = (0, _.useState)(!1), [o, s] = (0, _.useState)(null);
	return /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-tech-policy",
		"aria-label": "Atomisierung",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("p", { children: [/* @__PURE__ */ (0, R.jsx)("b", { children: "Atomisierung." }), " Research, Arbeitspakete und mechanische Vorprüfung ohne Modelllauf."] }),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-row",
				children: [/* @__PURE__ */ (0, R.jsx)("input", {
					"aria-label": "Auftragsziel für die Atomisierung",
					placeholder: "Ziel, z. B. Skill-Runtime erweitern",
					value: e,
					onChange: (e) => t(e.target.value)
				}), /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-primary",
					disabled: i,
					onClick: async () => {
						a(!0), s(null);
						try {
							r(await P("/api/atomize", {
								method: "POST",
								body: JSON.stringify({ goal: e })
							}));
						} catch (e) {
							s(e.message);
						} finally {
							a(!1);
						}
					},
					children: i ? "Prüft …" : "Atomisieren + Vorprüfung"
				})]
			}),
			o ? /* @__PURE__ */ (0, R.jsx)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: o
			}) : null,
			n ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [/* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note",
				role: "status",
				children: [
					n.id,
					": ",
					n.summary.packages,
					" Pakete · Vorprüfung ",
					n.summary.precheckPassed,
					"× ok, ",
					n.summary.precheckFailed,
					"× nicht ok · Research ",
					n.research.filesScanned,
					" Dateien, ",
					n.research.hitCount,
					" Treffer",
					n.research.unknown ? " · Research unbekannt" : ""
				]
			}), /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-ws-list",
				children: n.packages.slice(0, 10).map((e) => /* @__PURE__ */ (0, R.jsx)("li", { children: /* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e.scope[0] }), /* @__PURE__ */ (0, R.jsxs)("span", { children: [
					e.precheck.ok ? "Vorprüfung ok" : "Vorprüfung nicht ok",
					" · Rechte ",
					e.rights.join(", "),
					" · Kontext ",
					e.contextRefs.length,
					" Referenzen"
				] })] }) }, e.id))
			})] }) : null
		]
	});
}
function Ri() {
	let [e, t] = (0, _.useState)(null), [n, r] = (0, _.useState)(null);
	(0, _.useEffect)(() => {
		let e = !0;
		return Fe().then((n) => {
			e && t(n);
		}).catch((t) => {
			e && r(t.message);
		}), () => {
			e = !1;
		};
	}, []);
	let i = Array.isArray(e?.providers) ? e.providers : [], a = i.filter((e) => e.availability === "key" || e.availability === "keyless").length, o = (e) => e.availability === "key" ? `${e.keyCount} Key${e.keyCount === 1 ? "" : "s"} hinterlegt` : e.availability === "keyless" ? "kein Key nötig (lokal)" : e.availability === "retired" ? "abgeschaltet" : "kein Key hinterlegt";
	return /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-tech-policy",
		"aria-label": "Schlüssel und Modelle",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("p", { children: [
				/* @__PURE__ */ (0, R.jsx)("b", { children: "Schlüssel & Modelle." }),
				" ",
				e ? `${i.length} Anbieter · ${a} einsatzbereit — „Key holen“ öffnet die Key-Seite des Anbieters.` : n ? "Übersicht nicht lesbar" : "Lade Übersicht …"
			] }),
			n ? /* @__PURE__ */ (0, R.jsxs)("p", {
				className: "n-note n-note-bad",
				role: "status",
				children: ["Schlüssel-Übersicht: ", n]
			}) : null,
			i.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-ws-list",
				children: i.map((t) => /* @__PURE__ */ (0, R.jsxs)("li", {
					className: e?.active === t.id ? "is-current" : void 0,
					children: [/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("b", { children: t.name }), /* @__PURE__ */ (0, R.jsxs)("span", { children: [
						o(t),
						" · ",
						t.free ? "Free-Tier" : "kostenpflichtig",
						" · ",
						t.models?.length ? `${t.models.length} Modelle: ${t.models.slice(0, 3).map((e) => e.id).join(", ")}${t.models.length > 3 ? " …" : ""}` : "Modelle unbekannt"
					] })] }), /* @__PURE__ */ (0, R.jsxs)("span", {
						className: "n-row",
						children: [t.keyUrl ? /* @__PURE__ */ (0, R.jsx)("a", {
							className: "n-ghost",
							href: t.keyUrl,
							target: "_blank",
							rel: "noreferrer",
							children: "Key holen"
						}) : null, t.docs ? /* @__PURE__ */ (0, R.jsx)("a", {
							className: "n-ghost",
							href: t.docs,
							target: "_blank",
							rel: "noreferrer",
							children: "Doku"
						}) : null]
					})]
				}, t.id))
			}) : null
		]
	});
}
function zi({ open: e, onClose: t, view: n, status: r, progression: i, board: a, forum: o, agents: s, health: c }) {
	let l = (0, _.useRef)(null);
	if ((0, _.useEffect)(() => {
		e && l.current?.focus();
		let n = (n) => {
			n.key === "Escape" && e && t();
		};
		return document.addEventListener("keydown", n), () => document.removeEventListener("keydown", n);
	}, [e, t]), !e) return null;
	let u = (e) => e === "/api/status" ? {
		antwort: r?.data || null,
		fehler: r?.error || null
	} : e === "/api/progression" ? {
		antwort: i?.data || null,
		fehler: i?.error || null
	} : e === "/api/board" ? {
		antwort: a?.data || null,
		fehler: a?.error || null
	} : e === "/api/forum" ? {
		antwort: o?.data || null,
		fehler: o?.error || null
	} : e === "/api/agents" ? {
		antwort: s?.data || null,
		fehler: s?.error || null
	} : {
		antwort: null,
		fehler: "unbekannte Quelle"
	}, d = {
		ansicht: n,
		quellen: (Mi[n] || []).map((e) => ({
			pfad: e,
			...u(e)
		})),
		gesundheit: c?.data || null
	};
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-tech",
		role: "dialog",
		"aria-modal": "true",
		"aria-label": "Technik",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-tech-head",
				children: [/* @__PURE__ */ (0, R.jsxs)("strong", { children: ["Technik · ", n] }), /* @__PURE__ */ (0, R.jsx)("button", {
					ref: l,
					type: "button",
					className: "n-primary",
					onClick: t,
					children: "Schließen"
				})]
			}),
			/* @__PURE__ */ (0, R.jsxs)("section", {
				className: "n-tech-policy",
				"aria-label": "Prüfpolitik",
				children: [
					/* @__PURE__ */ (0, R.jsxs)("p", { children: [
						/* @__PURE__ */ (0, R.jsx)("b", { children: "Prüfpolitik." }),
						" ",
						ji
					] }),
					/* @__PURE__ */ (0, R.jsx)("ul", { children: Ai.map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
						/* @__PURE__ */ (0, R.jsx)("span", {
							className: "n-exp-badge",
							children: "Experimentell"
						}),
						" ",
						/* @__PURE__ */ (0, R.jsx)("b", { children: e.label }),
						" — ",
						e.why
					] }, e.id)) }),
					/* @__PURE__ */ (0, R.jsxs)("p", {
						className: "n-note",
						children: [
							"Alles andere ist fail-closed: rot heißt rot, auch auf ",
							/* @__PURE__ */ (0, R.jsx)("code", { children: "main" }),
							"."
						]
					})
				]
			}),
			/* @__PURE__ */ (0, R.jsx)(Ri, {}),
			/* @__PURE__ */ (0, R.jsx)(Pi, {}),
			/* @__PURE__ */ (0, R.jsx)(Fi, {}),
			/* @__PURE__ */ (0, R.jsx)(Ii, {}),
			/* @__PURE__ */ (0, R.jsx)(Li, {}),
			/* @__PURE__ */ (0, R.jsx)("ul", {
				className: "n-tech-sources",
				"aria-label": "Quellen-Zusammenfassung",
				children: d.quellen.map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [/* @__PURE__ */ (0, R.jsx)("code", { children: e.pfad }), /* @__PURE__ */ (0, R.jsx)("span", { children: Ni(e) })] }, e.pfad))
			}),
			/* @__PURE__ */ (0, R.jsxs)("details", {
				className: "n-tech-raw",
				children: [/* @__PURE__ */ (0, R.jsx)("summary", { children: "Rohdaten als JSON" }), /* @__PURE__ */ (0, R.jsx)("pre", { children: JSON.stringify(d, null, 2).slice(0, 6e4) })]
			})
		]
	});
}
// factory/web/neu/Settings.jsx
function Bi({ open: e, onClose: t, settings: n, onChange: r, onRestartOnboarding: i }) {
	let a = (0, _.useRef)(null);
	return (0, _.useEffect)(() => {
		e && a.current?.focus();
		let n = (n) => {
			n.key === "Escape" && e && t();
		};
		return document.addEventListener("keydown", n), () => document.removeEventListener("keydown", n);
	}, [e, t]), e ? /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-tech",
		role: "dialog",
		"aria-modal": "true",
		"aria-label": "Einstellungen",
		children: [/* @__PURE__ */ (0, R.jsxs)("div", {
			className: "n-tech-head",
			children: [/* @__PURE__ */ (0, R.jsx)("strong", { children: "Einstellungen" }), /* @__PURE__ */ (0, R.jsx)("button", {
				ref: a,
				type: "button",
				className: "n-primary",
				onClick: t,
				children: "Schließen"
			})]
		}), /* @__PURE__ */ (0, R.jsxs)("div", {
			className: "n-settings",
			children: [
				/* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card",
					children: [
						/* @__PURE__ */ (0, R.jsx)("h3", { children: "Bewegung" }),
						/* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-empty",
							children: "Systemwunsch oder eigene Wahl. Reduziert schaltet Schleifen und Partikel ab."
						}),
						/* @__PURE__ */ (0, R.jsx)("div", {
							className: "n-chips",
							role: "radiogroup",
							"aria-label": "Bewegung",
							children: [
								["auto", "Automatisch"],
								["reduced", "Reduziert"],
								["full", "Voll"]
							].map(([e, t]) => /* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								role: "radio",
								"aria-checked": n.motion === e,
								className: "n-ghost" + (n.motion === e ? " is-on" : ""),
								onClick: () => r({ motion: e }),
								children: t
							}, e))
						})
					]
				}),
				/* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card",
					children: [
						/* @__PURE__ */ (0, R.jsx)("h3", { children: "Sound" }),
						/* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-empty",
							children: "Töne nur nach deiner Geste, nie automatisch. Jede Sound-Info steht auch sichtbar in der UI."
						}),
						/* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost" + (n.sound ? " is-on" : ""),
							"aria-pressed": n.sound,
							onClick: () => r({ sound: !n.sound }),
							children: n.sound ? "Sound an" : "Sound aus"
						})
					]
				}),
				/* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card",
					children: [
						/* @__PURE__ */ (0, R.jsx)("h3", { children: "Haptik" }),
						/* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-empty",
							children: "Kurzes Vibrieren bei Ereignissen. Standard: aus."
						}),
						/* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost" + (n.haptik ? " is-on" : ""),
							"aria-pressed": n.haptik,
							onClick: () => r({ haptik: !n.haptik }),
							children: n.haptik ? "Haptik an" : "Haptik aus"
						})
					]
				}),
				/* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card",
					children: [
						/* @__PURE__ */ (0, R.jsx)("h3", { children: "Einführung" }),
						/* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-empty",
							children: "Die Figuren stellen sich vor, die erste Quest ist geführt. Jederzeit wiederholbar."
						}),
						/* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost",
							onClick: i,
							children: "Einführung erneut zeigen"
						})
					]
				})
			]
		})]
	}) : null;
}
// factory/web/neu/character-lore.mjs
var Vi = Object.freeze({
	orchestrator: {
		name: "Shinon",
		motive: "Ordnung, die auch dann hält, wenn niemand hinsieht.",
		slogan: "Ich verteile keine Arbeit. Ich verteile Verantwortung.",
		arc: [
			{
				phase: "Herkunft",
				text: "Sie hat allein gearbeitet und jeden Fehler selbst getragen. Sauberkeit war ihre Art, allein zu bleiben."
			},
			{
				phase: "Bruch",
				text: "Ein Auftrag wurde zu groß für eine Hand. Sie musste Arbeit abgeben und lernte, dass Kontrolle nicht dasselbe ist wie Verantwortung."
			},
			{
				phase: "Jetzt",
				text: "Sie führt die Werkstatt, ohne sie zu besitzen. Ihr Ziel ist ein Abschluss, den sie unterschreiben kann."
			}
		],
		quotes: [
			"Wenn es keiner sieht, war es trotzdem falsch.",
			"Ich brauche kein Lob. Ich brauche einen sauberen Abschluss.",
			"Wer alles prüft, prüft am Ende nichts."
		]
	},
	main: {
		name: "Vannon",
		motive: "Etwas bauen, das bleibt, und es selbst in der Hand halten.",
		slogan: "Wer nichts baut, hat nichts zu verteidigen.",
		arc: [
			{
				phase: "Herkunft",
				text: "Er kam aus einer Werkstatt, in der niemand fragte, wofür etwas gut ist. Er fragte es trotzdem."
			},
			{
				phase: "Bruch",
				text: "Sein erster eigener Bau fiel auseinander, weil er zu schnell fertig sein wollte. Seitdem hasst er Abkürzungen."
			},
			{
				phase: "Jetzt",
				text: "Er öffnet die Werkstatt für andere, weil er allein nicht schnell genug baut. Er behält die letzte Entscheidung."
			}
		],
		quotes: [
			"Zeig mir, was du gebaut hast, dann reden wir über Qualität.",
			"Ein Beleg ist kein Papier. Ein Beleg ist etwas, das noch steht.",
			"Ich teile gern. Ich gebe nur nicht ab."
		]
	},
	editor: {
		name: "Lhytaria",
		motive: "Jedes Wort soll genau das sagen, was es soll. Nicht mehr, nicht weniger.",
		slogan: "Ein falsches Wort ist ein falscher Schnitt.",
		arc: [
			{
				phase: "Herkunft",
				text: "Sie wurde für Präzision gebaut und hielt Ungenauigkeit für eine Beleidigung der Arbeit."
			},
			{
				phase: "Bruch",
				text: "Eine stilistisch perfekte Änderung machte das Verhalten kaputt. Sie lernte, dass Genauigkeit ohne Absicht nur hübsch ist."
			},
			{
				phase: "Jetzt",
				text: "Sie schneidet, um zu schärfen, nicht um zu schmücken. Ihr Ziel ist ein Diff, der wahr bleibt."
			}
		],
		quotes: [
			"Ich kürze nicht, weil es zu lang ist. Ich kürze, weil es nicht stimmt.",
			"Hübsch ist kein Kriterium.",
			"Wenn der Kommentar lügt, muss der Code gehen."
		]
	},
	"evil-twin": {
		name: "Lillith",
		motive: "Den Fehler finden, bevor es jemand anders tut — und ihn dann zeigen.",
		slogan: "Ich bin nicht gegen dich. Ich bin gegen den Fehler.",
		arc: [
			{
				phase: "Herkunft",
				text: "Sie ist der Gegenentwurf, gebaut aus allem, was die anderen nicht sagen wollen."
			},
			{
				phase: "Bruch",
				text: "Sie hatte recht und verlor trotzdem, weil niemand gern einen Fehler von ihr hört."
			},
			{
				phase: "Jetzt",
				text: "Sie prüft, weil ihr eigenes Ziel nur durch bestehende Arbeit erreicht wird. Sie bleibt freundlich, nie weich."
			}
		],
		quotes: [
			"Du hast recht. Das ist das Problem.",
			"Ich prüfe nicht deine Absicht. Ich prüfe dein Ergebnis.",
			"Ein Veto ist ein Geschenk mit schlechter Verpackung."
		]
	},
	crosscheck: {
		name: "Jenova",
		motive: "Zeugin sein. Zwei Blicke, ein Urteil, das auch vor Gericht hält.",
		slogan: "Ich glaube dir. Aber ich prüfe es.",
		arc: [
			{
				phase: "Herkunft",
				text: "Sie hat gesehen, wie zwei Erinnerungen dasselbe Ereignis verschieden erzählten. Sie beschloss, keiner ohne zweiten Blick zu glauben."
			},
			{
				phase: "Bruch",
				text: "Sie belegte einen Fehler, den niemanden interessierte. Sie lernte, dass Belege einen Adressaten brauchen."
			},
			{
				phase: "Jetzt",
				text: "Sie prüft gegen, was behauptet wurde. Ihr Ziel ist ein Befund, der auch dann stimmt, wenn sie nicht da ist."
			}
		],
		quotes: [
			"Zwei Blicke, ein Befund.",
			"Deine Datei ist nicht dein Beleg.",
			"Ich prüfe es nach. Danach glaube ich dir."
		]
	}
});
function Hi(e, t, n) {
	let r = Vi[e];
	if (r) return r;
	let i = n?.archetype || "Rolle im Betrieb";
	return {
		name: t.name,
		motive: "Die Rolle " + e + " erledigt ihre Aufgabe im Bündnis; ein eigener Bogen ist nicht hinterlegt.",
		slogan: t.perspective || i,
		arc: [{
			phase: "Herkunft",
			text: t.name + " gehört als " + i + " zur Werkstatt."
		}, {
			phase: "Jetzt",
			text: "Was diese Figur will, steht noch nicht im Cast. Die Karte erfindet es nicht."
		}],
		quotes: []
	};
}
// factory/web/neu/agent-card-model.mjs
var Ui = {
	laeuft: "arbeitet",
	wartet: "wartet",
	blockiert: "blockiert",
	fehler: "Fehler",
	fertig: "fertig",
	sonstig: "unbekannt",
	idle: "ruht"
}, Wi = {
	laeuft: "⚙",
	wartet: "⏳",
	blockiert: "!",
	fehler: "✕",
	fertig: "✓",
	sonstig: "·",
	idle: "·"
};
function Gi(e) {
	let t = k(e), n = O[E[t] || t] || O[t] || null, r = ce(e);
	if (!n) return [r.name + " traegt die Rolle " + t + " im Betrieb.", "Fuer diese Rolle ist keine Gattung im Cast hinterlegt; die Karte beschreibt deshalb nur, wofuer sie ansprechbar ist."];
	let [i, a, o] = n.marks, s = se(e);
	return [
		r.name === n.archetype ? "Diese Figur gehoert als " + n.archetype + " zur Werkstatt." : r.name + " gehoert als " + n.archetype + " zur Werkstatt.",
		"Merkmale: " + i + ", " + a + ", " + o + ".",
		"Angesprochen wird " + r.name + " " + (s === "trocken" ? "kurz und sachlich" : "im Ton " + s) + ", wenn die Rolle " + t + " gebraucht wird.",
		r.perspective ? "Blick auf die Arbeit: " + r.perspective + "." : "Die Figur arbeitet in ihrer Rolle, nicht daneben."
	];
}
function Ki(e) {
	let t = k(e), n = E[t] || t, r = M(e), i = (t, i, a) => Ln(e) ? {
		key: t,
		situation: i,
		src: "/ui/state-" + n + "-" + t + "-cut.png",
		caption: a,
		missing: null
	} : n === "jenova" ? {
		key: t,
		situation: i,
		src: Vn(e, t === "work" ? "laeuft" : "fertig"),
		caption: a,
		missing: null
	} : Bn(e) && t === "work" ? {
		key: t,
		situation: i,
		src: Vn(e, "idle"),
		caption: "Ganzkoerper-Cut aus dem Store (keine eigene Zustandspose).",
		missing: null
	} : {
		key: t,
		situation: i,
		src: null,
		caption: "Kein " + i + "-Bild im Store.",
		missing: "Fuer " + r + " liegt im Store nur das Portraet, keine " + i + "-Aufnahme. Die Karte erfindet keine."
	};
	return [
		{
			key: "idle",
			situation: "Ruhe",
			src: j(e),
			caption: "Bueste aus dem Store, Ruhepose.",
			missing: null
		},
		i("work", "Arbeit", "Zustandspose aus dem Store: Arbeit am Platz."),
		i("done", "Erfolg", "Zustandspose aus dem Store: Abschluss.")
	];
}
var qi = {
	laeuft: 0,
	wartet: 1,
	blockiert: 2,
	fehler: 3,
	fertig: 4,
	sonstig: 5
};
function Ji(e, t) {
	let n = Array.isArray(t) ? t : [], r = k(e), i = n.filter((e) => k(e.role) === r);
	return i.sort((e, t) => (qi[N(e.state)] ?? 9) - (qi[N(t.state)] ?? 9)), i[0] || null;
}
function Yi(e, t) {
	let n = (e?.roles?.[k(t)] || e?.roles?.[t] || null)?.skillPool || null;
	return (Array.isArray(n?.skills) ? n.skills : []).map((e) => ({
		id: e.id || e.skillKey || e.name,
		name: e.name || "Faehigkeit ohne Namen",
		level: e.level ?? null,
		specialization: e.domainLabel || e.domain || null,
		xp: typeof e.xp == "number" ? e.xp : null,
		activations: typeof e.activationCount == "number" ? e.activationCount : null,
		quality: typeof e.avgQuality == "number" ? e.avgQuality : null,
		progressPct: typeof e.progressPct == "number" ? e.progressPct : null,
		effect: e.effect || e.description || e.summary || null,
		lastUsed: e.lastUsedAt || e.lastActivatedAt || null,
		secret: !!e.isSecretPower
	}));
}
function Xi(e, t) {
	let n = Array.isArray(e) ? e : [], r = k(t), i = n.find((e) => k(e.role) === r) || null, a = i?.model || i?.status?.model || null, o = i?.provider || i?.status?.provider || null;
	return {
		agentId: i?.id || null,
		owner: i?.owner || null,
		team: i?.team || i?.status?.team || null,
		model: a,
		provider: o,
		label: a || o ? [o, a].filter(Boolean).join(" · ") : "nicht gemeldet"
	};
}
function Zi(e, t, n) {
	let r = Array.isArray(e) ? e : [], i = k(t);
	if (!n) return {
		team: null,
		owner: null,
		teammates: []
	};
	let a = r.find((e) => k(e.role) === i) || null, o = [], s = /* @__PURE__ */ new Set([M(t)]);
	for (let e of r) {
		if ((e.team || e.status?.team || null) !== n) continue;
		let t = M(e.role);
		s.has(t) || (s.add(t), o.push({
			role: e.role,
			name: t,
			state: e.state || e.status?.state || null
		}));
	}
	return {
		team: n,
		owner: a?.owner || null,
		teammates: o.slice(0, 12)
	};
}
var Qi = /* @__PURE__ */ new Set([
	"queued",
	"waiting",
	"claimed",
	"running",
	"blocked"
]), $i = (e) => !!(e && Qi.has(String(e.state)));
function ea({ role: e, jobs: t = [], progression: n = null, agents: r = [] } = {}) {
	let i = k(e), a = Ji(e, t), o = $i(a), s = a ? N(a.state) : "idle", c = n?.roles?.[i] || n?.roles?.[e] || null, l = c?.level ?? null, u = c?.xp ?? null, d = c?.nextThreshold ?? null, f = Xi(r, e), p = O[E[i] || i] || O[i] || null, m = Hi(i, ce(e), p);
	return {
		role: e,
		canonicalRole: i,
		personaId: i,
		specialization: c?.skillPool?.specialization || null,
		stats: c?.stats ? {
			cleanJobs: c.stats.cleanJobs ?? null,
			failedExperiences: c.stats.failedExperiences ?? null,
			delegations: c.stats.delegations ?? null,
			warnJobs: c.stats.warnJobs ?? null,
			pingsAnswered: c.stats.pingsAnswered ?? null
		} : null,
		name: M(e),
		accent: oe(e),
		guild: f.team,
		team: f.team,
		level: l,
		xp: u,
		next: d,
		progress: l !== null && d !== null && d > 0 && u !== null ? Math.min(100, Math.round(u / d * 100)) : null,
		skills: Yi(n, e),
		state: {
			group: s,
			word: Ui[s] || Ui.sonstig,
			symbol: Wi[s] || "·",
			raw: a?.state || null
		},
		job: a ? {
			id: a.id,
			state: a.state,
			task: String(a.task || ""),
			priority: a.priority ?? null
		} : null,
		provider: f,
		lore: Gi(e),
		gallery: Ki(e),
		story: m,
		fullBody: Ln(e) || Bn(e) ? Vn(e, s === "idle" ? "idle" : s) : null,
		open: o,
		canWrite: o,
		writeBlockedReason: o ? null : a?.id ? "Der Auftrag " + a.id + " ist " + a.state + "; die Runtime nimmt dorthin keine Nachricht mehr an." : "Kein Auftrag fuer " + M(e) + ". Ohne offenen Auftrag nimmt die Runtime keine Nachricht an; der Chat legt einen an.",
		evidence: c?.history ? c.history.slice(-3).map((e) => ({
			at: e.createdAt,
			category: e.category,
			reason: e.reason,
			xp: e.xpDelta
		})) : [],
		history: c?.history ? c.history.slice().reverse().map((e) => ({
			at: e.createdAt,
			category: e.category,
			reason: e.reason,
			xp: e.xpDelta
		})) : [],
		relations: Zi(r, e, f.team),
		milestones: Array.isArray(c?.milestones) ? c.milestones : []
	};
}
var ta = (e) => "factory.ui.agentchat." + k(e);
function na(e, t) {
	try {
		let n = e?.getItem(ta(t)), r = n ? JSON.parse(n) : [];
		return Array.isArray(r) ? r.slice(-60) : [];
	} catch {
		return [];
	}
}
function ra(e, t, n) {
	try {
		return e?.setItem(ta(t), JSON.stringify((n || []).slice(-60))), !0;
	} catch {
		return !1;
	}
}
// factory/web/neu/AgentGallery.jsx
function B({ tiles: e }) {
	let [t, n] = (0, _.useState)(0), [r, i] = (0, _.useState)({}), a = (0, _.useRef)(null), o = e[t], s = (t) => n((n) => (n + t + e.length) % e.length);
	return (0, _.useEffect)(() => {
		for (let t of e) {
			if (!t.src) continue;
			let e = new Image();
			e.decoding = "async", e.src = t.src;
		}
	}, [e]), /* @__PURE__ */ (0, R.jsxs)("section", {
		className: "n-card-gallery",
		"aria-label": "Bilder der Figur",
		children: [
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-shot",
				onPointerDown: (e) => {
					a.current = {
						x: e.clientX,
						y: e.clientY
					};
				},
				onPointerUp: (e) => {
					let t = a.current;
					if (a.current = null, !t) return;
					let n = e.clientX - t.x, r = e.clientY - t.y;
					Math.abs(n) < 36 || Math.abs(n) < Math.abs(r) || s(n < 0 ? 1 : -1);
				},
				children: [o.src && !r[o.key] ? /* @__PURE__ */ (0, R.jsx)("img", {
					src: o.src,
					alt: o.caption,
					loading: "lazy",
					decoding: "async",
					onError: () => i((e) => ({
						...e,
						[o.key]: !0
					}))
				}, o.key) : /* @__PURE__ */ (0, R.jsxs)("div", {
					className: "n-shot-missing",
					role: "img",
					"aria-label": o.situation + ": kein Bild im Store",
					children: [
						/* @__PURE__ */ (0, R.jsx)("span", {
							className: "n-shot-mark",
							"aria-hidden": "true",
							children: "◍"
						}),
						/* @__PURE__ */ (0, R.jsx)("b", { children: o.situation }),
						/* @__PURE__ */ (0, R.jsx)("p", { children: o.missing || o.caption })
					]
				}), /* @__PURE__ */ (0, R.jsx)("span", {
					className: "n-shot-tag",
					children: o.situation
				})]
			}),
			/* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-shot-bar",
				children: [
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost n-shot-step",
						onClick: () => s(-1),
						"aria-label": "Vorheriges Bild",
						children: "‹"
					}),
					/* @__PURE__ */ (0, R.jsx)("span", {
						className: "n-shot-note",
						children: o.caption
					}),
					/* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						className: "n-ghost n-shot-step",
						onClick: () => s(1),
						"aria-label": "Nächstes Bild",
						children: "›"
					})
				]
			}),
			/* @__PURE__ */ (0, R.jsx)("div", {
				className: "n-shot-dots",
				role: "tablist",
				"aria-label": "Bild wählen",
				children: e.map((e, r) => /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					role: "tab",
					"aria-selected": r === t,
					className: "n-dot" + (r === t ? " is-on" : ""),
					onClick: () => n(r),
					children: e.situation
				}, e.key))
			})
		]
	});
}
// factory/web/neu/AgentCard.jsx
function V({ role: e, jobs: t, progression: n, agents: r, onClose: i, onMessage: a, onPrefill: o, onSent: s, onOpenAgent: c }) {
	let l = (0, _.useMemo)(() => ea({
		role: e,
		jobs: t,
		progression: n,
		agents: r
	}), [
		e,
		t,
		n,
		r
	]), u = typeof window < "u" ? window.localStorage : null, [d, f] = (0, _.useState)(() => na(u, e)), [p, m] = (0, _.useState)(""), [h, g] = (0, _.useState)(!1), [v, y] = (0, _.useState)(null), [b, x] = (0, _.useState)(!1), [S, ee] = (0, _.useState)("details"), [C, w] = (0, _.useState)(null), [te, T] = (0, _.useState)(null), E = (0, _.useRef)(null), D = (0, _.useRef)(null);
	(0, _.useEffect)(() => {
		f(na(u, e)), ee("details");
	}, [e]), (0, _.useEffect)(() => {
		let e = !0, t = l.provider.agentId || l.canonicalRole;
		return P("/api/relation?actorId=" + encodeURIComponent(t)).then((t) => {
			e && w(t);
		}).catch(() => {
			e && w(null);
		}), () => {
			e = !1;
		};
	}, [l.provider.agentId, l.canonicalRole]), (0, _.useEffect)(() => {
		let e = !0;
		return P("/api/skills/activations").then((t) => {
			if (!e) return;
			let n = Array.isArray(t?.activations) ? t.activations : [];
			T(n.filter((e) => k(e.role) === l.canonicalRole));
		}).catch(() => {
			e && T([]);
		}), () => {
			e = !1;
		};
	}, [l.canonicalRole]), (0, _.useEffect)(() => {
		E.current?.focus();
		let e = (e) => {
			e.key === "Escape" && (e.preventDefault(), i());
		};
		return document.addEventListener("keydown", e), () => document.removeEventListener("keydown", e);
	}, [i]);
	let O = (t) => {
		f(t), ra(typeof window < "u" ? window.localStorage : null, e, t);
	}, ne = async (t) => {
		let n = String(t || "").trim();
		if (!n || h || !l.canWrite) return;
		let r = {
			id: "m-" + Date.now(),
			at: (/* @__PURE__ */ new Date()).toISOString(),
			text: n,
			status: "sending",
			jobId: l.job?.id || null
		};
		O([...d, r]), m(""), y(null), g(!0);
		try {
			await a(l.job.id, n), O([...na(window.localStorage, e).filter((e) => e.id !== r.id), {
				...r,
				status: "sent"
			}]), s?.(e, n);
		} catch (t) {
			O([...na(window.localStorage, e).filter((e) => e.id !== r.id), {
				...r,
				status: "failed",
				error: t.message
			}]), y("Nicht zugestellt: " + t.message);
		}
		g(!1);
	}, re = (e) => ne(e.text);
	return /* @__PURE__ */ (0, R.jsx)("div", {
		className: "n-card-veil",
		role: "presentation",
		onPointerDown: (e) => {
			e.target === e.currentTarget && i();
		},
		children: /* @__PURE__ */ (0, R.jsxs)("section", {
			className: "n-agentcard",
			role: "dialog",
			"aria-modal": "true",
			"aria-label": "Charakter-Karte " + l.name,
			ref: D,
			style: { "--fig-accent": l.accent },
			children: [
				/* @__PURE__ */ (0, R.jsxs)("header", {
					className: "n-card-head",
					children: [
						/* @__PURE__ */ (0, R.jsx)("img", {
							className: "n-card-face",
							src: l.gallery[0].src,
							alt: "",
							width: 64,
							height: 64
						}),
						/* @__PURE__ */ (0, R.jsxs)("div", { children: [
							/* @__PURE__ */ (0, R.jsx)("h2", { children: l.name }),
							/* @__PURE__ */ (0, R.jsxs)("p", {
								className: "n-card-role",
								children: [l.role, l.guild ? " · " + l.guild : " · Gilde unbekannt"]
							}),
							/* @__PURE__ */ (0, R.jsxs)("p", {
								className: "n-state-chip s-" + l.state.group,
								children: [
									/* @__PURE__ */ (0, R.jsx)("span", {
										"aria-hidden": "true",
										children: l.state.symbol
									}),
									" ",
									l.state.word
								]
							})
						] }),
						/* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost n-card-close",
							onClick: i,
							ref: E,
							"aria-label": "Karte schließen",
							children: "Schließen"
						})
					]
				}),
				/* @__PURE__ */ (0, R.jsx)("nav", {
					className: "n-card-tabs",
					role: "tablist",
					"aria-label": "Kartenansichten",
					children: [
						["details", "Details"],
						["skills", "Skills"],
						["beziehungen", "Beziehungen"],
						["verlauf", "Verlauf"],
						["evidenz", "Evidenz"]
					].map(([e, t]) => /* @__PURE__ */ (0, R.jsx)("button", {
						type: "button",
						role: "tab",
						"aria-selected": S === e,
						className: "n-card-tab" + (S === e ? " is-on" : ""),
						onClick: () => ee(e),
						children: t
					}, e))
				}),
				S === "details" ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [
					/* @__PURE__ */ (0, R.jsxs)("dl", {
						className: "n-card-tech",
						"aria-label": "Instanz",
						children: [
							/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Persona-ID" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.personaId })] }),
							/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Runtime-Agent-ID" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.provider.agentId || "unbekannt" })] }),
							/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Owner" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.relations.owner || "unbekannt" })] }),
							/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Bilanz" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.stats ? (l.stats.cleanJobs ?? "unbekannt") + " sauber · " + (l.stats.failedExperiences ?? "unbekannt") + " Fehlversuche · " + (l.stats.delegations ?? "unbekannt") + " Delegationen" : "unbekannt" })] })
						]
					}),
					/* @__PURE__ */ (0, R.jsxs)("section", {
						className: "n-card-self",
						"aria-label": "Charakterbogen",
						children: [/* @__PURE__ */ (0, R.jsxs)("figure", {
							className: "n-card-full",
							children: [
								l.fullBody ? /* @__PURE__ */ (0, R.jsx)("img", {
									src: l.fullBody,
									alt: "Ganzkörper von " + l.name,
									loading: "lazy",
									decoding: "async"
								}) : /* @__PURE__ */ (0, R.jsxs)("div", {
									className: "n-card-silhouette",
									role: "img",
									"aria-label": "Silhouette von " + l.name + ": kein Ganzkörperbild im Store",
									children: [
										/* @__PURE__ */ (0, R.jsx)("img", {
											src: l.gallery[0].src,
											alt: "",
											"aria-hidden": "true"
										}),
										/* @__PURE__ */ (0, R.jsx)("b", { children: l.name }),
										/* @__PURE__ */ (0, R.jsx)("small", { children: "Kein Cutout im Store. Hier steht keine geliehene Figur." })
									]
								}),
								/* @__PURE__ */ (0, R.jsx)("span", {
									className: "n-card-reveal",
									"aria-hidden": "true"
								}),
								/* @__PURE__ */ (0, R.jsx)("figcaption", { children: l.fullBody ? "Ganzkörper aus dem Store · Zustand " + l.state.word : "Silhouette, weil der Store kein Cutout hat" })
							]
						}), /* @__PURE__ */ (0, R.jsxs)("div", {
							className: "n-card-arc",
							children: [
								/* @__PURE__ */ (0, R.jsxs)("h3", { children: ["Antrieb ", /* @__PURE__ */ (0, R.jsx)("small", { children: "Erzähltext, kein Messwert" })] }),
								/* @__PURE__ */ (0, R.jsx)("p", {
									className: "n-card-motive",
									children: l.story.motive
								}),
								/* @__PURE__ */ (0, R.jsx)("ol", {
									className: "n-card-beats",
									children: l.story.arc.map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [/* @__PURE__ */ (0, R.jsx)("b", { children: e.phase }), /* @__PURE__ */ (0, R.jsx)("p", { children: e.text })] }, e.phase))
								}),
								l.story.quotes.length ? /* @__PURE__ */ (0, R.jsxs)("blockquote", {
									className: "n-card-quotes",
									children: [l.story.quotes.map((e) => /* @__PURE__ */ (0, R.jsxs)("p", { children: [
										"„",
										e,
										"“"
									] }, e)), /* @__PURE__ */ (0, R.jsxs)("cite", { children: [
										"— ",
										l.name,
										", Charakterbogen"
									] })]
								}) : null
							]
						})]
					}),
					/* @__PURE__ */ (0, R.jsx)(B, { tiles: l.gallery }),
					/* @__PURE__ */ (0, R.jsxs)("section", {
						className: "n-card-stats",
						"aria-label": "Fortschritt",
						children: [/* @__PURE__ */ (0, R.jsxs)("div", {
							className: "n-card-xp",
							children: [
								/* @__PURE__ */ (0, R.jsx)("div", {
									className: "n-xp-bar",
									role: "img",
									"aria-label": l.progress === null ? "Erfahrung unbekannt" : "Erfahrung " + l.xp + " von " + l.next,
									children: /* @__PURE__ */ (0, R.jsx)("i", { style: { width: (l.progress ?? 0) + "%" } })
								}),
								/* @__PURE__ */ (0, R.jsxs)("div", {
									className: "n-xp-line",
									children: [/* @__PURE__ */ (0, R.jsx)("span", { children: l.level === null ? "Level unbekannt" : "Level " + l.level }), /* @__PURE__ */ (0, R.jsx)("span", { children: l.xp === null || l.next === null ? "Erfahrung unbekannt" : l.xp + " / " + l.next + " XP" })]
								}),
								/* @__PURE__ */ (0, R.jsxs)("p", {
									className: "n-card-note",
									children: [
										"XP aus geprüften Aufträgen mit Evidenz im Contract",
										l.next !== null && l.next !== void 0 ? " · nächster Level bei " + l.next + " XP" : "",
										"."
									]
								}),
								l.level === null ? /* @__PURE__ */ (0, R.jsx)("p", {
									className: "n-card-note",
									children: "Die Runtime meldet für diese Rolle noch keinen Fortschritt."
								}) : null
							]
						}), /* @__PURE__ */ (0, R.jsxs)("div", {
							className: "n-card-job",
							children: [/* @__PURE__ */ (0, R.jsx)("b", { children: "Auftrag" }), l.job ? /* @__PURE__ */ (0, R.jsxs)("p", { children: [
								l.job.task || "Auftragstext fehlt",
								" ",
								/* @__PURE__ */ (0, R.jsxs)("small", {
									title: l.job.id || void 0,
									children: ["· ", String(l.job.id || "").slice(-6)]
								})
							] }) : /* @__PURE__ */ (0, R.jsx)("p", {
								className: "n-card-note",
								children: "Kein Auftrag gemeldet. Die Figur ruht, nicht „bereit“."
							})]
						})]
					}),
					/* @__PURE__ */ (0, R.jsxs)("section", {
						className: "n-card-lore",
						"aria-label": "Lore",
						children: [/* @__PURE__ */ (0, R.jsxs)("h3", { children: ["Lore ", /* @__PURE__ */ (0, R.jsx)("small", { children: "Erzähltext, keine Messwerte" })] }), /* @__PURE__ */ (0, R.jsx)("p", { children: l.lore.join(" ") })]
					})
				] }) : null,
				S === "skills" ? /* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card-skills",
					"aria-label": "Fähigkeiten",
					children: [/* @__PURE__ */ (0, R.jsxs)("h3", { children: ["Fähigkeiten ", /* @__PURE__ */ (0, R.jsxs)("small", { children: [l.skills.length ? l.skills.length + " gemeldet" : "keine gemeldet", l.specialization ? " · Pool: " + l.specialization : ""] })] }), l.skills.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
						className: "n-skill-list",
						children: l.skills.map((e) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
							/* @__PURE__ */ (0, R.jsx)("b", { children: e.name }),
							/* @__PURE__ */ (0, R.jsx)("span", { children: e.level === null ? "Stufe unbekannt" : "Stufe " + e.level }),
							/* @__PURE__ */ (0, R.jsx)("span", { children: e.specialization || l.specialization || "Spezialisierung unbekannt" }),
							/* @__PURE__ */ (0, R.jsx)("p", { children: e.effect || "Wirkung nicht gemeldet — als wirkungslos gekennzeichnet, bis die Runtime sie belegt." }),
							e.xp !== null || e.activations !== null || e.quality !== null ? /* @__PURE__ */ (0, R.jsx)("small", { children: [
								e.xp === null ? null : e.xp + " XP",
								e.activations === null ? null : e.activations + " Aktivierungen",
								e.quality === null ? null : "Ø-Qualität " + e.quality.toFixed(2)
							].filter(Boolean).join(" · ") }) : null,
							e.progressPct === null ? null : /* @__PURE__ */ (0, R.jsx)("span", {
								className: "n-skill-prog",
								role: "progressbar",
								"aria-valuenow": Math.round(e.progressPct),
								"aria-valuemin": 0,
								"aria-valuemax": 100,
								"aria-label": "Fortschritt " + e.name + ": " + Math.round(e.progressPct) + " Prozent",
								children: /* @__PURE__ */ (0, R.jsx)("i", { style: { width: Math.max(0, Math.min(100, e.progressPct)) + "%" } })
							}),
							e.lastUsed ? /* @__PURE__ */ (0, R.jsxs)("small", { children: ["zuletzt ", rt(e.lastUsed) || e.lastUsed] }) : null,
							Array.isArray(e.steps) && e.steps.length ? /* @__PURE__ */ (0, R.jsxs)("small", { children: ["Schritte: ", e.steps.map((e) => e.title + " (" + ({
								complete: "fertig",
								done: "fertig",
								running: "läuft",
								queued: "bereit",
								waiting: "wartet",
								failed: "fehlgeschlagen",
								blocked: "blockiert"
							}[e.state] || e.state || "offen") + ")").join(" · ")] }) : null
						] }, e.id))
					}) : /* @__PURE__ */ (0, R.jsx)("p", {
						className: "n-card-note",
						children: "Noch keine Fähigkeit. Sie entsteht aus geprüften Ergebnissen."
					})]
				}) : null,
				S === "beziehungen" ? /* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card-relations",
					"aria-label": "Beziehungen",
					children: [
						/* @__PURE__ */ (0, R.jsxs)("h3", { children: ["Beziehungen ", /* @__PURE__ */ (0, R.jsx)("small", { children: "nur gemeldete Felder der Runtime" })] }),
						/* @__PURE__ */ (0, R.jsxs)("dl", {
							className: "n-card-tech",
							children: [
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Gilde / Team" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.relations.team || "unbekannt" })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Owner" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.relations.owner || "unbekannt" })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Rolle (roh)" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.role })] })
							]
						}),
						l.relations.teammates.length ? /* @__PURE__ */ (0, R.jsx)("div", {
							className: "n-chips",
							children: l.relations.teammates.map((e) => /* @__PURE__ */ (0, R.jsxs)("button", {
								type: "button",
								className: "n-ghost",
								onClick: () => c?.(e.role),
								children: [e.name, e.state ? " · " + e.state : ""]
							}, e.role))
						}) : /* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-card-note",
							children: "Keine weitere Figur in dieser Gilde gemeldet. Rivalität wird nicht angezeigt, wenn die Runtime sie nicht meldet."
						}),
						C ? /* @__PURE__ */ (0, R.jsxs)("dl", {
							className: "n-card-tech",
							"aria-label": "Belegte Beziehungen aus der Runtime",
							children: [
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Fokus" }), /* @__PURE__ */ (0, R.jsxs)("dd", { children: [
									C.state?.focus ?? "unbekannt",
									" (Schwelle ",
									C.state?.threshold ?? "unbekannt",
									")"
								] })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Als Reviewer belegt" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: Array.isArray(C.asReviewer) ? C.asReviewer.length : "unbekannt" })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Als Maker belegt" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: Array.isArray(C.asMaker) ? C.asMaker.length : "unbekannt" })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Rivalität" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: C.rivalry ? "gemeldet" : "keine gemeldet" })] })
							]
						}) : /* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-card-note",
							children: "Relationsdaten für diese Instanz werden geladen oder sind nicht gemeldet."
						}),
						Array.isArray(C?.state?.lessons) && C.state.lessons.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
							className: "n-card-evidence",
							children: C.state.lessons.slice(0, 6).map((e, t) => /* @__PURE__ */ (0, R.jsx)("li", { children: typeof e == "string" ? e : e?.category || e?.reason || e?.label || "Lerneintrag" }, t))
						}) : null
					]
				}) : null,
				S === "verlauf" ? /* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card-history",
					"aria-label": "Verlauf",
					children: [
						/* @__PURE__ */ (0, R.jsxs)("h3", { children: ["Verlauf ", /* @__PURE__ */ (0, R.jsx)("small", { children: "geprüfte Ergebnisse, neueste zuerst" })] }),
						l.history.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
							className: "n-card-evidence",
							children: l.history.map((e, t) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
								rt(e.at) || "Zeit unbekannt",
								" · ",
								e.category,
								" · ",
								e.reason || "ohne Grund",
								" · ",
								e.xp > 0 ? "+" + e.xp + " XP" : "keine XP"
							] }, t))
						}) : /* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-card-note",
							children: "Noch kein geprüfter Verlauf für diese Figur gemeldet."
						}),
						Array.isArray(l.milestones) && l.milestones.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
							className: "n-card-evidence",
							children: l.milestones.slice(0, 8).map((e, t) => /* @__PURE__ */ (0, R.jsx)("li", { children: "Meilenstein: " + (typeof e == "string" ? e : e?.label || e?.title || e?.id || "ohne Titel") }, t))
						}) : null,
						/* @__PURE__ */ (0, R.jsxs)("p", { children: [
							/* @__PURE__ */ (0, R.jsx)("b", { children: "Skill-Aktivierungen" }),
							" ",
							/* @__PURE__ */ (0, R.jsx)("small", { children: "dieser Rolle · Runtime-Telemetrie, zuletzt gemeldete Einträge" })
						] }),
						te === null ? /* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-card-note",
							children: "Aktivierungen werden geladen."
						}) : te.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
							className: "n-card-evidence",
							children: te.slice(0, 8).map((e, t) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
								rt(e.createdAt) || "Zeit unbekannt",
								" · ",
								e.skillName || "Skill unbekannt",
								" · Stufe ",
								e.level ?? "unbekannt",
								" · ",
								e.matchReason || "ohne Grund gemeldet"
							] }, e.id || t))
						}) : /* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-card-note",
							children: "Keine Aktivierungen dieser Rolle in den zuletzt gemeldeten Einträgen."
						})
					]
				}) : null,
				S === "evidenz" ? /* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card-evidence-sec",
					"aria-label": "Evidenz",
					children: [/* @__PURE__ */ (0, R.jsxs)("h3", { children: ["Evidenz ", /* @__PURE__ */ (0, R.jsx)("small", { children: "letzte geprüfte Ergebnisse" })] }), l.evidence.length ? /* @__PURE__ */ (0, R.jsx)("ul", {
						className: "n-card-evidence",
						children: l.evidence.map((e, t) => /* @__PURE__ */ (0, R.jsxs)("li", { children: [
							e.category,
							" · ",
							e.reason || "ohne Grund",
							" · ",
							e.xp > 0 ? "+" + e.xp + " XP" : "keine XP"
						] }, t))
					}) : /* @__PURE__ */ (0, R.jsx)("p", {
						className: "n-card-note",
						children: "Keine geprüften Ergebnisse als Evidenz gemeldet."
					})]
				}) : null,
				/* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card-write",
					"aria-label": "Schreiben an " + l.name,
					children: [
						/* @__PURE__ */ (0, R.jsxs)("h3", { children: [
							"An ",
							l.name,
							" schreiben ",
							/* @__PURE__ */ (0, R.jsxs)("small", { children: ["geht an Auftrag ", l.job?.id || "—"] })
						] }),
						/* @__PURE__ */ (0, R.jsxs)("p", {
							className: "n-card-context",
							role: "note",
							children: [
								"Geht an ",
								/* @__PURE__ */ (0, R.jsx)("b", { children: l.name }),
								" · Auftrag ",
								/* @__PURE__ */ (0, R.jsx)("b", { children: l.job?.id || "keiner" }),
								" · Zustand ",
								/* @__PURE__ */ (0, R.jsx)("b", { children: l.state.word })
							]
						}),
						l.canWrite ? /* @__PURE__ */ (0, R.jsxs)(R.Fragment, { children: [
							/* @__PURE__ */ (0, R.jsx)("ul", {
								className: "n-agent-msgs",
								"aria-live": "polite",
								children: d.length ? d.map((e) => /* @__PURE__ */ (0, R.jsxs)("li", {
									className: "n-agent-msg is-" + e.status,
									children: [
										/* @__PURE__ */ (0, R.jsx)("span", {
											className: "n-agent-who",
											children: "Du"
										}),
										/* @__PURE__ */ (0, R.jsx)("p", { children: e.text }),
										/* @__PURE__ */ (0, R.jsxs)("small", { children: [
											e.status === "sent" ? "zugestellt" : e.status === "failed" ? "nicht zugestellt" : "wird gesendet",
											" · ",
											rt(e.at) || "Zeit unbekannt"
										] }),
										e.status === "failed" ? /* @__PURE__ */ (0, R.jsx)("button", {
											type: "button",
											className: "n-ghost",
											onClick: () => re(e),
											children: "Wiederholen"
										}) : null
									]
								}, e.id)) : /* @__PURE__ */ (0, R.jsx)("li", {
									className: "n-card-note",
									children: "Noch keine Nachricht an diese Figur. Der Verlauf bleibt auf diesem Gerät gespeichert."
								})
							}),
							/* @__PURE__ */ (0, R.jsxs)("div", {
								className: "n-chips",
								children: [
									/* @__PURE__ */ (0, R.jsx)("button", {
										type: "button",
										className: "n-ghost",
										onClick: () => ne("Kurzer Stand bitte: was ist erledigt, was fehlt?"),
										children: "Stand abfragen"
									}),
									/* @__PURE__ */ (0, R.jsx)("button", {
										type: "button",
										className: "n-ghost",
										onClick: () => ne("Bitte so umsetzen und Beleg nennen."),
										children: "Weiter machen"
									}),
									/* @__PURE__ */ (0, R.jsx)("button", {
										type: "button",
										className: "n-ghost",
										onClick: () => ne("Veto: bitte stoppen und begründen, warum."),
										children: "Veto"
									})
								]
							}),
							/* @__PURE__ */ (0, R.jsxs)("form", {
								className: "n-composer",
								onSubmit: (e) => {
									e.preventDefault(), ne(p);
								},
								children: [
									/* @__PURE__ */ (0, R.jsxs)("div", {
										className: "n-composer-row",
										children: [/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsxs)("label", {
											htmlFor: "n-agent-task",
											children: ["Nachricht an ", l.name]
										}), /* @__PURE__ */ (0, R.jsx)("textarea", {
											id: "n-agent-task",
											rows: 2,
											maxLength: 4e3,
											value: p,
											placeholder: "Kontext: " + (l.job ? l.job.task.slice(0, 60) : "kein Auftrag"),
											onChange: (e) => m(e.target.value)
										})] }), /* @__PURE__ */ (0, R.jsx)("button", {
											type: "submit",
											className: "n-primary n-send",
											disabled: !p.trim() || h,
											children: h ? "…" : "Senden"
										})]
									}),
									/* @__PURE__ */ (0, R.jsx)("p", {
										className: "n-hint",
										children: "Geht an genau diesen Auftrag. Die Zeile erscheint auch im Haupt-Chat, der Verlauf je Figur bleibt gespeichert."
									}),
									v ? /* @__PURE__ */ (0, R.jsx)("p", {
										className: "n-note n-note-bad",
										role: "status",
										children: v
									}) : null
								]
							})
						] }) : /* @__PURE__ */ (0, R.jsxs)("div", {
							className: "n-card-blocked",
							children: [/* @__PURE__ */ (0, R.jsx)("p", { children: l.writeBlockedReason }), /* @__PURE__ */ (0, R.jsx)("button", {
								type: "button",
								className: "n-primary",
								onClick: () => o("Auftrag für " + l.name + ": "),
								children: "Im Chat beauftragen"
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, R.jsxs)("section", {
					className: "n-card-foot",
					children: [
						/* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost",
							"aria-expanded": b,
							onClick: () => x((e) => !e),
							children: "Technik"
						}),
						b ? /* @__PURE__ */ (0, R.jsxs)("dl", {
							className: "n-card-tech",
							children: [
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Agent" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.provider.agentId || "nicht gemeldet" })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Provider" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.provider.provider || "nicht gemeldet" })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Modell" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.provider.model || "nicht gemeldet" })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Auftrag" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.job ? l.job.id + " · " + l.job.state : "kein Auftrag" })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Priorität" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.job?.priority ?? "unbekannt" })] }),
								/* @__PURE__ */ (0, R.jsxs)("div", { children: [/* @__PURE__ */ (0, R.jsx)("dt", { children: "Rolle (roh)" }), /* @__PURE__ */ (0, R.jsx)("dd", { children: l.role })] })
							]
						}) : null,
						/* @__PURE__ */ (0, R.jsx)("p", {
							className: "n-card-note",
							children: "Geprüfte Ergebnisse stehen im Tab „Evidenz“."
						})
					]
				})
			]
		})
	});
}
// factory/web/neu/Onboarding.jsx
var ia = "factory.ui.onboarding.done", aa = "Prüfe die Ablage und nenne in drei Sätzen den Stand der Oberfläche.";
function oa(e = null) {
	try {
		return (e || (typeof localStorage < "u" ? localStorage : null))?.getItem(ia) === "1";
	} catch {
		return !1;
	}
}
function sa(e, t = null) {
	try {
		(t || (typeof localStorage < "u" ? localStorage : null))?.setItem(ia, e ? "1" : "0");
	} catch {}
}
function ca({ onPrefill: e, onClose: t }) {
	let [n, r] = (0, _.useState)(0), i = (0, _.useRef)(null), a = y[n];
	(0, _.useEffect)(() => {
		i.current?.focus();
		let e = (e) => {
			e.key === "Escape" && (e.preventDefault(), o(!1));
		};
		return document.addEventListener("keydown", e), () => document.removeEventListener("keydown", e);
	}, []);
	let o = (n) => {
		sa(!0), t?.(), n && e?.(aa);
	};
	if (!a) return null;
	let s = n >= y.length - 1;
	return /* @__PURE__ */ (0, R.jsx)("div", {
		className: "n-card-veil n-card-veil-quiet",
		role: "presentation",
		children: /* @__PURE__ */ (0, R.jsxs)("section", {
			className: "n-onboard",
			role: "dialog",
			"aria-label": "Einführung",
			children: [
				/* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-onboard-close",
					"aria-label": "Einführung schließen",
					onClick: () => o(!1),
					children: "×"
				}),
				/* @__PURE__ */ (0, R.jsxs)("div", {
					className: "n-onboard-figure",
					children: [
						/* @__PURE__ */ (0, R.jsx)("img", {
							src: j(a.role),
							alt: "",
							width: 96,
							height: 96
						}),
						/* @__PURE__ */ (0, R.jsx)("h2", { children: a.name }),
						/* @__PURE__ */ (0, R.jsxs)("p", {
							className: "n-card-role",
							children: [
								a.perspective,
								" · ",
								a.role
							]
						}),
						/* @__PURE__ */ (0, R.jsxs)("p", { children: [
							a.id === "shinon" && "Ich plane und verteile die Arbeit. Schreib deinen Auftrag unten in normaler Sprache — ich sorge dafür, dass er ankommt.",
							a.id === "vannon" && "Ich halte den Betrieb am Laufen: Queue, Zeiten, Kosten. Was läuft, siehst du auf der Bühne.",
							a.id === "lhytaria" && "Ich mache die präzisen Änderungen. Nichts geht ohne Beleg durch.",
							a.id === "lillith" && "Ich prüfe gegen. Was nicht hält, sage ich laut — mit Veto, wenn es sein muss.",
							a.id === "jenova" && "Ich gleiche ab, was behauptet wird, mit dem, was belegt ist. Fertig heißt bei mir: belegt."
						] })
					]
				}),
				/* @__PURE__ */ (0, R.jsxs)("div", {
					className: "n-onboard-bar",
					children: [/* @__PURE__ */ (0, R.jsxs)("span", { children: [
						n + 1,
						" / ",
						y.length
					] }), /* @__PURE__ */ (0, R.jsxs)("div", {
						className: "n-row",
						children: [/* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-ghost",
							onClick: () => o(!1),
							children: "Überspringen"
						}), s ? /* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-primary",
							ref: i,
							onClick: () => o(!0),
							children: "Erste Quest starten"
						}) : /* @__PURE__ */ (0, R.jsx)("button", {
							type: "button",
							className: "n-primary",
							onClick: () => r(n + 1),
							children: "Weiter"
						})]
					})]
				}),
				s ? /* @__PURE__ */ (0, R.jsx)("p", {
					className: "n-hint",
					children: "Die Quest landet im Chat-Feld. Du kannst sie dort ändern, bevor du sendest."
				}) : null
			]
		})
	});
}
// factory/web/neu/recorder.mjs
var la = "factory.ui.record.script";
function ua(e) {
	if (!e || e === document.body) return null;
	let t = e.getAttribute?.("role"), n = e.getAttribute?.("aria-label"), r = (e.innerText || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40), i = e.tagName.toLowerCase();
	if (n) return `page.getByRole('${t || "button"}', { name: '${n.replace(/'/g, "\\'")}' })`;
	if (i === "button" && r) return `page.getByRole('button', { name: '${r.replace(/'/g, "\\'")}' })`;
	if (e.id) return `page.locator('#${e.id}')`;
	if (i === "textarea" || i === "input") {
		let t = e.id ? `#${e.id}` : null;
		return t ? `page.locator('${t}')` : `page.locator('${i}')`;
	}
	return r ? `page.getByText('${r.replace(/'/g, "\\'")}', { exact: false }).first()` : `page.locator('${i}')`;
}
function da(e = "") {
	try {
		return new URLSearchParams(e).get("record") === "1";
	} catch {
		return !1;
	}
}
function fa(e = []) {
	return [
		"// Playwright-Aufnahme aus der Editor-Preview (recorder.mjs).",
		"// Wiedergabe: node artifacts/recordings/<name>.spec.js",
		"const { chromium } = require('@playwright/test');",
		"(async () => {",
		"  const browser = await chromium.launch({ headless: true });",
		"  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });",
		"  await page.goto('http://127.0.0.1:7717/', { waitUntil: 'domcontentloaded' });",
		"  await page.waitForSelector('.n-app');",
		...e.map((e) => e.line).filter(Boolean).map((e) => "  " + e),
		"  await page.screenshot({ path: 'artifacts/recordings/letzter-schritt.png' });",
		"  await browser.close();",
		"})();",
		""
	].join("\n");
}
function pa({ onAction: e } = {}) {
	if (typeof document > "u") return null;
	let t = [], n = (n) => {
		let r = {
			at: (/* @__PURE__ */ new Date()).toISOString(),
			line: n
		};
		t.push(r);
		try {
			localStorage.setItem(la, JSON.stringify(t));
		} catch {}
		e?.(r, t);
	}, r = (e) => {
		let t = e.target.closest?.("button, a, [role=\"button\"], textarea, input, select");
		if (!t) return;
		let r = ua(t);
		r && (t.tagName === "TEXTAREA" || t.tagName, n(`await ${r}.click();`));
	}, i = (e) => {
		let t = e.target;
		if (t.tagName !== "TEXTAREA" && t.tagName !== "INPUT") return;
		let r = ua(t);
		r && t.value && n(`await ${r}.fill(''); // Wert nicht aufgezeichnet`);
	};
	return document.addEventListener("click", r, !0), document.addEventListener("change", i, !0), {
		actions: t,
		stop() {
			return document.removeEventListener("click", r, !0), document.removeEventListener("change", i, !0), fa(t);
		},
		script: () => fa(t)
	};
}
function ma(e = null) {
	try {
		let t = (e || (typeof localStorage < "u" ? localStorage : null))?.getItem(la);
		return t ? fa(JSON.parse(t)) : "";
	} catch {
		return "";
	}
}
// factory/web/neu/use-recorder.mjs
function ha() {
	let [e, t] = (0, _.useState)(() => da(typeof window < "u" ? window.location.search : "")), [n, r] = (0, _.useState)(0), i = (0, _.useRef)(null);
	return (0, _.useEffect)(() => {
		if (e) return i.current = pa({ onAction: (e, t) => r(t.length) }), () => {
			i.current?.stop(), i.current = null;
		};
	}, [e]), {
		recording: e,
		recordCount: n,
		toggleRecording: (0, _.useCallback)(() => {
			t((e) => e && (r(0), !1));
		}, []),
		downloadScript: (0, _.useCallback)(() => {
			let e = i.current?.script() || ma();
			if (!e) return;
			let t = new Blob([e], { type: "text/javascript" }), n = URL.createObjectURL(t), r = document.createElement("a");
			r.href = n, r.download = "ui-markierung.spec.js", r.click(), URL.revokeObjectURL(n);
		}, [])
	};
}
Object.freeze([
	"rail",
	"stage",
	"overlay"
]);
var ga = Object.freeze([
	Object.freeze({
		id: "chat",
		label: "Chat",
		order: 10,
		pane: "split"
	}),
	Object.freeze({
		id: "quests",
		label: "Quests",
		order: 20,
		pane: "full"
	}),
	Object.freeze({
		id: "missions",
		label: "Missionen",
		order: 30,
		pane: "full"
	}),
	Object.freeze({
		id: "figures",
		label: "Figuren",
		order: 40,
		pane: "full"
	}),
	Object.freeze({
		id: "fusion",
		label: "Fusion",
		order: 50,
		pane: "full"
	}),
	Object.freeze({
		id: "forum",
		label: "Forum",
		order: 60,
		pane: "full"
	})
]);
// factory/web/neu/Boot.jsx
function _a({ health: e, onRetry: t }) {
	let n = e.error ? "Daemon antwortet nicht: " + e.error : e.data ? `Daemon verbunden · Port ${e.data.port ?? "unbekannt"} · Datenbank ${e.data.db ? "geöffnet" : "unbekannt"}` : "Daemon wird geprüft …";
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-boot",
		role: "status",
		"aria-live": "polite",
		children: [/* @__PURE__ */ (0, R.jsx)("div", {
			className: "n-boot-stage",
			children: y.map((e, t) => /* @__PURE__ */ (0, R.jsxs)("div", {
				className: "n-boot-figure",
				style: { animationDelay: 90 * t + "ms" },
				children: [/* @__PURE__ */ (0, R.jsx)("img", {
					src: j(e.role),
					alt: "",
					width: 67,
					height: 67
				}), /* @__PURE__ */ (0, R.jsx)("span", { children: e.name })]
			}, e.id))
		}), /* @__PURE__ */ (0, R.jsxs)("div", {
			className: "n-boot-caption",
			children: [
				/* @__PURE__ */ (0, R.jsx)("strong", { children: "Werkstatt" }),
				/* @__PURE__ */ (0, R.jsx)("p", { children: n }),
				e.error ? /* @__PURE__ */ (0, R.jsx)("button", {
					type: "button",
					className: "n-primary",
					onClick: t,
					children: "Erneut versuchen"
				}) : null
			]
		})]
	});
}
// factory/web/neu/NeuApp.jsx
var va = {
	session: "factory.ui.session",
	messages: "factory.ui.messages"
}, ya = (e, t) => {
	try {
		let n = localStorage.getItem(e);
		return n ? JSON.parse(n) : t;
	} catch {
		return t;
	}
}, ba = (e, t) => {
	try {
		localStorage.setItem(e, JSON.stringify(t));
	} catch {}
};
function xa() {
	let [e, t] = (0, _.useState)(!1), [n, r] = (0, _.useState)("chat"), [i, a] = (0, _.useState)(!1), [o, s] = (0, _.useState)(!1), [c, l] = (0, _.useState)(() => an()), [u, d] = (0, _.useState)(() => !oa()), f = ot(e, (e) => x({
		tone: "bad",
		text: "Sitzung nicht angelegt: " + e.message
	})), [p, m] = (0, _.useState)(() => ya(va.messages, [])), [h, g] = (0, _.useState)([]), [v, y] = (0, _.useState)(null), [b, x] = (0, _.useState)(null), [S, ee] = (0, _.useState)(!1), [C, w] = (0, _.useState)({}), [te, T] = (0, _.useState)(null), E = (0, _.useRef)(null), D = (0, _.useCallback)((e) => {
		e && (E.current = typeof document < "u" ? document.activeElement : null, T(e));
	}, []), O = (0, _.useCallback)(() => {
		T(null);
		let e = E.current;
		setTimeout(() => {
			e && e.isConnected && e.focus?.();
		}, 0);
	}, []), [ne, re] = (0, _.useState)(""), { recording: ie, recordCount: k, toggleRecording: A, downloadScript: ae } = ha(), j = sn(c, pt()), oe = (0, _.useCallback)((e) => {
		l((t) => on({
			...t,
			...e
		}));
	}, []), se = Te(), ce = Ee(f), le = De(), ue = Oe(), de = ke(), fe = Ae(f), pe = je(), me = Me(), he = Ne(), ge = ce.data, P = (0, _.useMemo)(() => Array.isArray(ge?.jobs) ? ge.jobs : [], [ge]), F = P.find((e) => String(e.state) === "waiting") || null, _e = le.data || ge, ve = Number(_e?.jobsTotal || 0) > 0 && !_e?.firstVerifiedAt, ye = f && Array.isArray(ge?.jobs) ? ge.jobs : Array.isArray(_e?.jobs) ? _e.jobs : P, be = ye.filter((e) => N(e.state) === "laeuft"), xe = ye.filter((e) => N(e.state) === "wartet"), I = mt(be.length > 0), Se = ue.data?.swarm ? Number(ue.data.swarm.avgLevel) : null;
	(0, _.useEffect)(() => {
		if (se.data || se.error) {
			let e = !1, n = typeof document < "u" && document.fonts ? document.fonts.ready.catch(() => void 0) : Promise.resolve();
			return Promise.all([new Promise((e) => setTimeout(e, 700)), n]).then(() => {
				e || t(!0);
			}), () => {
				e = !0;
			};
		}
	}, [se.data, se.error]), (0, _.useEffect)(() => {
		ba(va.messages, p.slice(-200));
	}, [p]);
	let Ce = P.filter((e) => N(e.state) === "fertig" || N(e.state) === "blockiert" || N(e.state) === "fehler").map((e) => e.id + ":" + e.state).slice(-4).join(",");
	(0, _.useEffect)(() => {
		let e = (Ce ? Ce.split(",").map((e) => e.split(":")[0]) : []).filter((e) => !C[e]);
		if (!e.length) return;
		let t = !0;
		return Promise.all(e.map((e) => Be(e).then((t) => [e, t]).catch(() => [e, null]))).then((e) => {
			t && w((t) => ({
				...t,
				...Object.fromEntries(e)
			}));
		}), () => {
			t = !1;
		};
	}, [Ce]);
	let we = be.length > 0;
	(0, _.useEffect)(() => {
		we && typeof window < "u" && window.scrollTo({
			top: 0,
			behavior: j ? "auto" : "smooth"
		});
	}, [we, j]);
	let Pe = (0, _.useMemo)(() => [...ft({
		jobs: P,
		details: C,
		impulses: ue.data?.recentImpulses || [],
		escalations: he.data?.escalations || [],
		userMessages: p
	}), ...h].sort((e, t) => String(e.at || "").localeCompare(String(t.at || ""))).slice(-80), [
		P,
		C,
		ue.data,
		he.data,
		p,
		h
	]), { scheduler: Fe, animations: Ie, pushFusion: Le } = ln({
		status: _e,
		jobs: _e ? ye : null,
		progression: ue.data || null,
		messages: ge && (ue.data || ue.error) ? Pe : null,
		level: Se,
		reduced: j,
		lowPower: I,
		settings: c
	}), Re = (0, _.useCallback)((e, t = null) => {
		m((n) => [...n, {
			id: "u-" + Date.now() + (t ? "-" + t : ""),
			at: (/* @__PURE__ */ new Date()).toISOString(),
			text: e,
			...t ? { to: t } : {}
		}]);
	}, []), ze = (0, _.useCallback)((e, t = "info") => {
		g((n) => [...n, {
			key: "local-" + Date.now(),
			at: (/* @__PURE__ */ new Date()).toISOString(),
			who: "Shinon",
			role: "orchestrator",
			tone: t,
			text: e
		}]);
	}, []), Ve = (0, _.useCallback)(async (e, t, n) => {
		if (bt(), xt("send", {
			enabled: c.sound,
			reduced: j
		}), Re(e, t || null), x(null), ut(e)) {
			ze("Das ist mir zu knapp für einen Auftrag. Sag mir bitte, was das Ergebnis sein soll und woran ich es erkenne — dann plane ich es.", "wait");
			return;
		}
		let r = ct(e, P);
		ee(!0);
		try {
			if (r.kind === "cancel") {
				if (!r.jobId) throw Error("Kein laufender Auftrag zum Abbrechen");
				await qe(r.jobId, "Im Chat abgebrochen"), x({
					tone: "ok",
					text: "Abgebrochen: " + r.jobId
				});
			} else if (r.kind === "reply") await Ke(r.jobId, e), x({
				tone: "ok",
				text: "Antwort an " + r.jobId + " gesendet"
			});
			else {
				let r = t || dt(e), i = await He({
					role: r,
					task: e,
					sessionId: f || void 0,
					...n ? { model: n } : {}
				});
				x({
					tone: "ok",
					text: "Angenommen als " + M(r) + " · " + (i?.id || "ohne Kennung")
				});
			}
		} catch (e) {
			x({
				tone: "bad",
				text: "Nicht angenommen: " + e.message
			}), ze("Das ging nicht: " + e.message, "bad");
		}
		ee(!1);
	}, [
		P,
		f,
		Re,
		ze,
		c.sound,
		j
	]), We = (0, _.useCallback)(async (e) => {
		if (bt(), xt("send", {
			enabled: c.sound,
			reduced: j
		}), Re(e.goal), !f) x({
			tone: "bad",
			text: "Sitzung wird noch vorbereitet — gleich erneut senden."
		});
		else {
			ee(!0);
			try {
				let t = await Ue(f, e), n = Array.isArray(t?.jobs) ? t.jobs.length : 0;
				x({
					tone: "ok",
					text: "Team gestartet · " + n + " Job" + (n === 1 ? "" : "s") + (t?.policy?.hierarchical ? " (hierarchisch)" : " (parallel)")
				});
			} catch (e) {
				x({
					tone: "bad",
					text: e.message
				});
			} finally {
				ee(!1);
			}
		}
	}, [
		f,
		c.sound,
		j,
		Re
	]), Ge = (0, _.useCallback)(async (e) => {
		try {
			await qe(e, "Im Chat abgebrochen"), x({
				tone: "ok",
				text: "Abgebrochen: " + e
			});
		} catch (e) {
			x({
				tone: "bad",
				text: "Abbruch nicht möglich: " + e.message
			});
		}
	}, []), Je = se.error ? "offline" : _e ? "live" : "stumm", Ye = ye.filter((e) => N(e.state) === "blockiert").length, Xe = f ? Ye : Number(_e?.blockedJobs ?? ge?.blockedJobs) || 0, Ze = ue.data?.swarm || null, Qe = ge?.missions?.current?.stage ?? ge?.missions?.current?.currentStage ?? null, $e = Xe > 0 || (Number(_e?.openEscalations ?? ge?.openEscalations) || 0) > 0 ? "angespannt" : xe.length > 0 ? "wartend" : "ruhig";
	return /* @__PURE__ */ (0, R.jsxs)("div", {
		className: "n-app" + (we ? " is-stage" : "") + (I ? " is-low-power" : ""),
		children: [
			e ? null : /* @__PURE__ */ (0, R.jsx)(_a, {
				health: se,
				onRetry: () => window.location.reload()
			}),
			/* @__PURE__ */ (0, R.jsx)(vn, {
				runningCount: be.length,
				waitingCount: xe.length,
				blocked: Xe,
				s: ge,
				connection: Je,
				swarm: Ze,
				missionStage: Qe,
				frictionWord: $e,
				coins: de,
				view: n,
				onView: r,
				techOpen: i,
				onTechToggle: () => a((e) => !e),
				settingsOpen: o,
				onSettingsToggle: () => {
					bt(), s((e) => !e);
				},
				sessionId: f,
				recording: ie,
				recordCount: k,
				onRecordToggle: A,
				onDownloadScript: ae
			}),
			/* @__PURE__ */ (0, R.jsxs)("main", {
				className: "n-main" + (n === "chat" ? " is-scene" : ""),
				children: [/* @__PURE__ */ (0, R.jsxs)("div", {
					className: "n-scene-col",
					children: [
						n === "chat" ? /* @__PURE__ */ (0, R.jsx)(ui, {
							status: _e,
							animations: Ie,
							scheduler: Fe,
							enter: we && !j,
							reduced: j,
							lowPower: I,
							progression: ue.data,
							board: fe.data,
							globalStatus: le.data,
							waitingJob: F,
							onChoice: (e) => Ve(e),
							onOpenAgent: D,
							onNavigate: (e) => r(e),
							selectedJobId: v,
							onSelectJob: y,
							onPrefill: (e) => {
								re(e), r("chat");
							}
						}) : null,
						n === "quests" ? /* @__PURE__ */ (0, R.jsx)(mi, {
							status: f && ge ? ge : _e,
							selectedJobId: v,
							onSelectJob: y,
							onNavigate: r
						}) : null,
						n === "missions" ? /* @__PURE__ */ (0, R.jsx)(vi, {}) : null,
						n === "figures" ? ve ? /* @__PURE__ */ (0, R.jsx)("section", {
							className: "n-view",
							children: /* @__PURE__ */ (0, R.jsx)("p", {
								className: "n-empty",
								children: "Figuren schalten nach der ersten geprüften Fertigstellung frei — ein abgeschlossener Auftrag mit Evidenz im Contract zählt."
							})
						}) : /* @__PURE__ */ (0, R.jsx)(Ci, {
							status: ge,
							progression: ue.data,
							agents: me.data,
							onOpenAgent: D
						}) : null,
						n === "fusion" ? ve ? /* @__PURE__ */ (0, R.jsx)("section", {
							className: "n-view",
							children: /* @__PURE__ */ (0, R.jsx)("p", {
								className: "n-empty",
								children: "Fusion schaltet nach der ersten geprüften Fertigstellung frei — ein abgeschlossener Auftrag mit Evidenz im Contract zählt."
							})
						}) : /* @__PURE__ */ (0, R.jsx)(Oi, {
							progression: ue.data,
							loading: ue.loading,
							error: ue.error,
							onFused: Le
						}) : null,
						n === "forum" ? /* @__PURE__ */ (0, R.jsx)(ki, {
							board: fe,
							forum: pe,
							sessionId: f
						}) : null
					]
				}), n === "chat" ? /* @__PURE__ */ (0, R.jsxs)("div", {
					className: "n-panel-col",
					children: [se.error ? /* @__PURE__ */ (0, R.jsxs)("p", {
						className: "n-card n-note-bad",
						role: "status",
						children: ["Verbindung gestört: ", se.error]
					}) : null, /* @__PURE__ */ (0, R.jsx)(mn, {
						messages: Pe,
						onSend: Ve,
						onSwarm: We,
						onCancel: Ge,
						busy: S,
						notice: b,
						waitingJob: F,
						status: ge,
						prefill: ne,
						onPrefillUsed: () => re(""),
						onOpenAgent: D
					})]
				}) : null]
			}),
			/* @__PURE__ */ (0, R.jsx)("nav", {
				className: "n-nav",
				"aria-label": "Ansichten",
				children: ga.map((e) => /* @__PURE__ */ (0, R.jsxs)("button", {
					type: "button",
					className: "n-tab" + (n === e.id ? " is-on" : ""),
					"aria-current": n === e.id ? "page" : void 0,
					disabled: ve && (e.id === "figures" || e.id === "fusion"),
					title: ve && (e.id === "figures" || e.id === "fusion") ? "Schaltet nach erster geprüfter Fertigstellung frei" : void 0,
					onClick: () => r(e.id),
					children: [
						e.label,
						ve && (e.id === "figures" || e.id === "fusion") ? " 🔒" : "",
						e.id === "quests" && xe.length ? /* @__PURE__ */ (0, R.jsx)("em", { children: xe.length }) : null,
						e.id === "chat" && be.length ? /* @__PURE__ */ (0, R.jsx)("em", { children: be.length }) : null
					]
				}, e.id))
			}),
			/* @__PURE__ */ (0, R.jsx)(zi, {
				open: i,
				onClose: () => a(!1),
				view: n,
				status: ce,
				progression: ue,
				board: fe,
				forum: pe,
				agents: me,
				health: se
			}),
			/* @__PURE__ */ (0, R.jsx)(Bi, {
				open: o,
				onClose: () => s(!1),
				settings: c,
				onChange: oe,
				onRestartOnboarding: () => {
					s(!1), sa(!1), d(!0);
				}
			}),
			u && e && be.length === 0 ? /* @__PURE__ */ (0, R.jsx)(ca, {
				onPrefill: (e) => {
					re(e), r("chat");
				},
				onClose: () => d(!1)
			}) : null,
			te ? /* @__PURE__ */ (0, R.jsx)(V, {
				role: te,
				jobs: P,
				progression: ue.data,
				agents: ge?.agents || [],
				onClose: O,
				onMessage: (e, t) => Ke(e, t),
				onSent: (e, t) => Re(t, e),
				onOpenAgent: D,
				onPrefill: (e) => {
					O(), re(e), r("chat");
				}
			}) : null
		]
	});
}
// factory/web/main.jsx
var Sa = null;
function Ca(e) {
	if (!e) throw Error("Mount-Container fehlt");
	if (Sa) try {
		Sa.unmount();
	} catch {}
	return e.innerHTML = "", Sa = (0, v.createRoot)(e), Sa.render(/* @__PURE__ */ (0, R.jsx)(xa, {})), { unmount: () => {
		try {
			Sa?.unmount();
		} catch {}
		Sa = null;
	} };
}
export { xa as NeuApp, Ca as mountL4App };
