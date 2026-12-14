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
	var C = Array.isArray;
	function w() {}
	var T = {
		H: null,
		A: null,
		T: null,
		S: null
	}, E = Object.prototype.hasOwnProperty;
	function D(e, n, r) {
		var i = r.ref;
		return {
			$$typeof: t,
			type: e,
			key: n,
			ref: i === void 0 ? null : i,
			props: r
		};
	}
	function O(e, t) {
		return D(e.type, t, e.props);
	}
	function k(e) {
		return typeof e == "object" && !!e && e.$$typeof === t;
	}
	function A(e) {
		var t = {
			"=": "=0",
			":": "=2"
		};
		return "$" + e.replace(/[=:]/g, function(e) {
			return t[e];
		});
	}
	var j = /\/+/g;
	function M(e, t) {
		return typeof e == "object" && e && e.key != null ? A("" + e.key) : t.toString(36);
	}
	function ee(e) {
		switch (e.status) {
			case "fulfilled": return e.value;
			case "rejected": throw e.reason;
			default: switch (typeof e.status == "string" ? e.then(w, w) : (e.status = "pending", e.then(function(t) {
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
	function te(e, r, i, a, o) {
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
				case d: return c = e._init, te(c(e._payload), r, i, a, o);
			}
		}
		if (c) return o = o(e), c = a === "" ? "." + M(e, 0) : a, C(o) ? (i = "", c != null && (i = c.replace(j, "$&/") + "/"), te(o, r, i, "", function(e) {
			return e;
		})) : o != null && (k(o) && (o = O(o, i + (o.key == null || e && e.key === o.key ? "" : ("" + o.key).replace(j, "$&/") + "/") + c)), r.push(o)), 1;
		c = 0;
		var l = a === "" ? "." : a + ":";
		if (C(e)) for (var u = 0; u < e.length; u++) a = e[u], s = l + M(a, u), c += te(a, r, i, s, o);
		else if (u = h(e), typeof u == "function") for (e = u.call(e), u = 0; !(a = e.next()).done;) a = a.value, s = l + M(a, u++), c += te(a, r, i, s, o);
		else if (s === "object") {
			if (typeof e.then == "function") return te(ee(e), r, i, a, o);
			throw r = String(e), Error("Objects are not valid as a React child (found: " + (r === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : r) + "). If you meant to render a collection of children, use an array instead.");
		}
		return c;
	}
	function N(e, t, n) {
		if (e == null) return e;
		var r = [], i = 0;
		return te(e, r, "", "", function(e) {
			return t.call(n, e, i++);
		}), r;
	}
	function P(e) {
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
	var F = typeof reportError == "function" ? reportError : function(e) {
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
	function ne(e) {
		var t = T.T, n = {};
		n.types = t === null ? null : t.types, T.T = n;
		try {
			var r = e(), i = T.S;
			i !== null && i(n, r), typeof r == "object" && r && typeof r.then == "function" && r.then(w, F);
		} catch (e) {
			F(e);
		} finally {
			t !== null && n.types !== null && (t.types = n.types), T.T = t;
		}
	}
	function re(e) {
		var t = T.T;
		if (t !== null) {
			var n = t.types;
			n === null ? t.types = [e] : n.indexOf(e) === -1 && n.push(e);
		} else ne(re.bind(null, e));
	}
	var ie = {
		map: N,
		forEach: function(e, t, n) {
			N(e, function() {
				t.apply(this, arguments);
			}, n);
		},
		count: function(e) {
			var t = 0;
			return N(e, function() {
				t++;
			}), t;
		},
		toArray: function(e) {
			return N(e, function(e) {
				return e;
			}) || [];
		},
		only: function(e) {
			if (!k(e)) throw Error("React.Children.only expected to receive a single React element child.");
			return e;
		}
	};
	e.Activity = f, e.Children = ie, e.Component = y, e.Fragment = r, e.Profiler = a, e.PureComponent = x, e.StrictMode = i, e.Suspense = l, e.ViewTransition = p, e.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = T, e.__COMPILER_RUNTIME = {
		__proto__: null,
		c: function(e) {
			return T.H.useMemoCache(e);
		}
	}, e.addTransitionType = re, e.cache = function(e) {
		return function() {
			return e.apply(null, arguments);
		};
	}, e.cacheSignal = function() {
		return null;
	}, e.cloneElement = function(e, t, n) {
		if (e == null) throw Error("The argument must be a React element, but you passed " + e + ".");
		var r = _({}, e.props), i = e.key;
		if (t != null) for (a in t.key !== void 0 && (i = "" + t.key), t) !E.call(t, a) || a === "key" || a === "__self" || a === "__source" || a === "ref" && t.ref === void 0 || (r[a] = t[a]);
		var a = arguments.length - 2;
		if (a === 1) r.children = n;
		else if (1 < a) {
			for (var o = Array(a), s = 0; s < a; s++) o[s] = arguments[s + 2];
			r.children = o;
		}
		return D(e.type, i, r);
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
		if (t != null) for (r in t.key !== void 0 && (a = "" + t.key), t) E.call(t, r) && r !== "key" && r !== "__self" && r !== "__source" && (i[r] = t[r]);
		var o = arguments.length - 2;
		if (o === 1) i.children = n;
		else if (1 < o) {
			for (var s = Array(o), c = 0; c < o; c++) s[c] = arguments[c + 2];
			i.children = s;
		}
		if (e && e.defaultProps) for (r in o = e.defaultProps, o) i[r] === void 0 && (i[r] = o[r]);
		return D(e, a, i);
	}, e.createRef = function() {
		return { current: null };
	}, e.forwardRef = function(e) {
		return {
			$$typeof: c,
			render: e
		};
	}, e.isValidElement = k, e.lazy = function(e) {
		return {
			$$typeof: d,
			_payload: {
				_status: -1,
				_result: e
			},
			_init: P
		};
	}, e.memo = function(e, t) {
		return {
			$$typeof: u,
			type: e,
			compare: t === void 0 ? null : t
		};
	}, e.startTransition = ne, e.unstable_useCacheRefresh = function() {
		return T.H.useCacheRefresh();
	}, e.use = function(e) {
		return T.H.use(e);
	}, e.useActionState = function(e, t, n) {
		return T.H.useActionState(e, t, n);
	}, e.useCallback = function(e, t) {
		return T.H.useCallback(e, t);
	}, e.useContext = function(e) {
		return T.H.useContext(e);
	}, e.useDebugValue = function() {}, e.useDeferredValue = function(e, t) {
		return T.H.useDeferredValue(e, t);
	}, e.useEffect = function(e, t) {
		return T.H.useEffect(e, t);
	}, e.useEffectEvent = function(e) {
		return T.H.useEffectEvent(e);
	}, e.useId = function() {
		return T.H.useId();
	}, e.useImperativeHandle = function(e, t, n) {
		return T.H.useImperativeHandle(e, t, n);
	}, e.useInsertionEffect = function(e, t) {
		return T.H.useInsertionEffect(e, t);
	}, e.useLayoutEffect = function(e, t) {
		return T.H.useLayoutEffect(e, t);
	}, e.useMemo = function(e, t) {
		return T.H.useMemo(e, t);
	}, e.useOptimistic = function(e, t) {
		return T.H.useOptimistic(e, t);
	}, e.useReducer = function(e, t, n) {
		return T.H.useReducer(e, t, n);
	}, e.useRef = function(e) {
		return T.H.useRef(e);
	}, e.useState = function(e) {
		return T.H.useState(e);
	}, e.useSyncExternalStore = function(e, t, n) {
		return T.H.useSyncExternalStore(e, t, n);
	}, e.useTransition = function() {
		return T.H.useTransition();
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
			if (n(c) !== null) m = !0, S || (S = !0, O());
			else {
				var t = n(l);
				t !== null && j(x, t.startTime - e);
			}
		}
	}
	var S = !1, C = -1, w = 5, T = -1;
	function E() {
		return g ? !0 : !(e.unstable_now() - T < w);
	}
	function D() {
		if (g = !1, S) {
			var t = e.unstable_now();
			T = t;
			var i = !0;
			try {
				e: {
					m = !1, h && (h = !1, v(C), C = -1), p = !0;
					var a = f;
					try {
						t: {
							for (b(t), d = n(c); d !== null && !(d.expirationTime > t && E());) {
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
								u !== null && j(x, u.startTime - t), i = !1;
							}
						}
						break e;
					} finally {
						d = null, f = a, p = !1;
					}
					i = void 0;
				}
			} finally {
				i ? O() : S = !1;
			}
		}
	}
	var O;
	if (typeof y == "function") O = function() {
		y(D);
	};
	else if (typeof MessageChannel < "u") {
		var k = new MessageChannel(), A = k.port2;
		k.port1.onmessage = D, O = function() {
			A.postMessage(null);
		};
	} else O = function() {
		_(D, 0);
	};
	function j(t, n) {
		C = _(function() {
			t(e.unstable_now());
		}, n);
	}
	e.unstable_IdlePriority = 5, e.unstable_ImmediatePriority = 1, e.unstable_LowPriority = 4, e.unstable_NormalPriority = 3, e.unstable_Profiling = null, e.unstable_UserBlockingPriority = 2, e.unstable_cancelCallback = function(e) {
		e.callback = null;
	}, e.unstable_forceFrameRate = function(e) {
		0 > e || 125 < e ? console.error("forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported") : w = 0 < e ? Math.floor(1e3 / e) : 5;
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
		}, a > o ? (r.sortIndex = a, t(l, r), n(c) === null && r === n(l) && (h ? (v(C), C = -1) : h = !0, j(x, a - o))) : (r.sortIndex = s, t(c, r), m || p || (m = !0, S || (S = !0, O()))), r;
	}, e.unstable_shouldYield = E, e.unstable_wrapCallback = function(e) {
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
	function C(e, t, n) {
		return e === n || e === t && (x = e, !0);
	}
	function w(e, t, n) {
		return e === n ? (S = e, !1) : e === t && (S !== null && (x = e), !0);
	}
	function T(e) {
		if (e === null) return null;
		do
			e = e === null ? null : e.return;
		while (e && e.tag !== 5 && e.tag !== 27 && e.tag !== 3);
		return e || null;
	}
	function E(e, t, n) {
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
	var D = Object.assign, O = Symbol.for("react.element"), k = Symbol.for("react.transitional.element"), A = Symbol.for("react.portal"), j = Symbol.for("react.fragment"), M = Symbol.for("react.strict_mode"), ee = Symbol.for("react.profiler"), te = Symbol.for("react.consumer"), N = Symbol.for("react.context"), P = Symbol.for("react.forward_ref"), F = Symbol.for("react.suspense"), ne = Symbol.for("react.suspense_list"), re = Symbol.for("react.memo"), ie = Symbol.for("react.lazy"), ae = Symbol.for("react.activity"), I = Symbol.for("react.legacy_hidden"), oe = Symbol.for("react.memo_cache_sentinel"), se = Symbol.for("react.view_transition"), ce = Symbol.for("react.recoverable"), le = Symbol.iterator;
	function L(e) {
		return typeof e != "object" || !e ? null : (e = le && e[le] || e["@@iterator"], typeof e == "function" ? e : null);
	}
	var ue = Symbol.for("react.client.reference");
	function de(e) {
		if (e == null) return null;
		if (typeof e == "function") return e.$$typeof === ue ? null : e.displayName || e.name || null;
		if (typeof e == "string") return e;
		switch (e) {
			case j: return "Fragment";
			case ee: return "Profiler";
			case M: return "StrictMode";
			case F: return "Suspense";
			case ne: return "SuspenseList";
			case ae: return "Activity";
			case se: return "ViewTransition";
		}
		if (typeof e == "object") switch (e.$$typeof) {
			case A: return "Portal";
			case N: return e.displayName || "Context";
			case te: return (e._context.displayName || "Context") + ".Consumer";
			case P:
				var t = e.render;
				return e = e.displayName, e ||= (e = t.displayName || t.name || "", e === "" ? "ForwardRef" : "ForwardRef(" + e + ")"), e;
			case re: return t = e.displayName || null, t === null ? de(e.type) || "Memo" : t;
			case ie:
				t = e._payload, e = e._init;
				try {
					return de(e(t));
				} catch {}
		}
		return null;
	}
	var fe = Array.isArray, R = n.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, z = r.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, pe = {
		pending: !1,
		data: null,
		method: null,
		action: null
	}, me = [], he = -1;
	function ge(e) {
		return { current: e };
	}
	function _e(e) {
		0 > he || (e.current = me[he], me[he] = null, he--);
	}
	function B(e, t) {
		he++, me[he] = e.current, e.current = t;
	}
	var ve = ge(null), ye = ge(null), be = ge(null), xe = ge(null);
	function Se(e, t) {
		switch (B(be, t), B(ye, e), B(ve, null), t.nodeType) {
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
		_e(ve), B(ve, e);
	}
	function Ce() {
		_e(ve), _e(ye), _e(be);
	}
	function we(e) {
		var t = e.memoizedState;
		t !== null && (sh._currentValue = t.memoizedState, B(xe, e)), t = ve.current;
		var n = dp(t, e.type);
		t !== n && (B(ye, e), B(ve, n));
	}
	function Te(e) {
		ye.current === e && (_e(ve), _e(ye)), xe.current === e && (_e(xe), sh._currentValue = pe);
	}
	var Ee, De;
	function Oe(e) {
		if (Ee === void 0) try {
			throw Error();
		} catch (e) {
			var t = e.stack.trim().match(/\n( *(at )?)/);
			Ee = t && t[1] || "", De = -1 < e.stack.indexOf("\n    at") ? " (<anonymous>)" : -1 < e.stack.indexOf("@") ? "@unknown:0:0" : "";
		}
		return "\n" + Ee + e + De;
	}
	var V = !1;
	function ke(e, t) {
		if (!e || V) return "";
		V = !0;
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
			V = !1, Error.prepareStackTrace = n;
		}
		return (n = e ? e.displayName || e.name : "") ? Oe(n) : "";
	}
	function Ae(e, t) {
		switch (e.tag) {
			case 26:
			case 27:
			case 5: return Oe(e.type);
			case 16: return Oe("Lazy");
			case 13: return e.child !== t && t !== null ? Oe("Suspense Fallback") : Oe("Suspense");
			case 19: return Oe("SuspenseList");
			case 0:
			case 15: return ke(e.type, !1);
			case 11: return ke(e.type.render, !1);
			case 1: return ke(e.type, !0);
			case 31: return Oe("Activity");
			case 30: return Oe("ViewTransition");
			default: return "";
		}
	}
	function je(e) {
		try {
			var t = "", n = null;
			do
				t += Ae(e, n), n = e, e = e.return;
			while (e);
			return t;
		} catch (e) {
			return "\nError generating stack: " + e.message + "\n" + e.stack;
		}
	}
	var Me = Object.prototype.hasOwnProperty, Ne = t.unstable_scheduleCallback, Pe = t.unstable_cancelCallback, Fe = t.unstable_shouldYield, Ie = t.unstable_requestPaint, Le = t.unstable_now, Re = t.unstable_getCurrentPriorityLevel, ze = t.unstable_ImmediatePriority, Be = t.unstable_UserBlockingPriority, Ve = t.unstable_NormalPriority, He = t.unstable_LowPriority, Ue = t.unstable_IdlePriority, We = t.log, Ge = t.unstable_setDisableYieldValue, Ke = null, qe = null;
	function Je(e) {
		if (typeof We == "function" && Ge(e), qe && typeof qe.setStrictMode == "function") try {
			qe.setStrictMode(Ke, e);
		} catch {}
	}
	var Ye = Math.clz32 ? Math.clz32 : H, Xe = Math.log, Ze = Math.LN2;
	function H(e) {
		return e >>>= 0, e === 0 ? 32 : 31 - (Xe(e) / Ze | 0) | 0;
	}
	var Qe = 256, $e = 262144, et = 4194304;
	function tt(e) {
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
	function nt(e, t, n) {
		var r = e.pendingLanes;
		if (r === 0) return 0;
		var i = 0, a = e.suspendedLanes, o = e.pingedLanes;
		e = e.warmLanes;
		var s = r & 0x7ffffff;
		return s === 0 ? (s = r & ~a, s === 0 ? o === 0 ? n || (n = r & ~e, n !== 0 && (i = tt(n))) : i = tt(o) : i = tt(s)) : (r = s & ~a, r === 0 ? (o &= s, o === 0 ? n || (n = s & ~e, n !== 0 && (i = tt(n))) : i = tt(o)) : i = tt(r)), i === 0 ? 0 : t !== 0 && t !== i && (t & a) === 0 && (a = i & -i, n = t & -t, a >= n || a === 32 && n & 4194048) ? t : i;
	}
	function rt(e, t) {
		return (e.pendingLanes & ~(e.suspendedLanes & ~e.pingedLanes) & t) === 0;
	}
	function it(e, t) {
		t & 8 && (t |= t & 32);
		var n = e.entangledLanes;
		if (n !== 0) for (e = e.entanglements, n &= t; 0 < n;) {
			var r = 31 - Ye(n), i = 1 << r;
			t |= e[r], n &= ~i;
		}
		return t;
	}
	function at(e, t) {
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
	function ot() {
		var e = et;
		return et <<= 1, !(et & 62914560) && (et = 4194304), e;
	}
	function st(e) {
		for (var t = [], n = 0; 31 > n; n++) t.push(e);
		return t;
	}
	function ct(e, t) {
		e.pendingLanes |= t, t !== 268435456 && (e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0);
	}
	function lt(e, t, n, r, i, a) {
		var o = e.pendingLanes;
		e.pendingLanes = n, e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0, e.expiredLanes &= n, e.entangledLanes &= n, e.errorRecoveryDisabledLanes &= n, e.shellSuspendCounter = 0;
		var s = e.entanglements, c = e.expirationTimes, l = e.hiddenUpdates;
		for (n = o & ~n; 0 < n;) {
			var u = 31 - Ye(n), d = 1 << u;
			s[u] = 0, c[u] = -1;
			var f = l[u];
			if (f !== null) for (l[u] = null, u = 0; u < f.length; u++) {
				var p = f[u];
				p !== null && (p.lane &= -536870913);
			}
			n &= ~d;
		}
		r !== 0 && ut(e, r, 0), a !== 0 && i === 0 && e.tag !== 0 && (e.suspendedLanes |= a & ~(o & ~t));
	}
	function ut(e, t, n) {
		e.pendingLanes |= t, e.suspendedLanes &= ~t;
		var r = 31 - Ye(t);
		e.entangledLanes |= t, e.entanglements[r] = e.entanglements[r] | 0x40000000 | n & 261930;
	}
	function dt(e, t) {
		var n = e.entangledLanes |= t;
		for (e = e.entanglements; n;) {
			var r = 31 - Ye(n), i = 1 << r;
			i & t | e[r] & t && (e[r] |= t), n &= ~i;
		}
	}
	function U(e, t) {
		var n = t & -t;
		return n = n & 42 ? 1 : ft(n), (n & (e.suspendedLanes | t)) === 0 ? n : 0;
	}
	function ft(e) {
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
	function pt(e) {
		return e &= -e, 2 < e ? 8 < e ? e & 0x7ffffff ? 32 : 268435456 : 8 : 2;
	}
	function mt() {
		var e = z.p;
		return e === 0 ? (e = window.event, e === void 0 ? 32 : Ch(e.type)) : e;
	}
	function ht(e, t) {
		var n = z.p;
		try {
			return z.p = e, t();
		} finally {
			z.p = n;
		}
	}
	var gt = Math.random().toString(36).slice(2), _t = "__reactFiber$" + gt, vt = "__reactProps$" + gt, yt = "__reactContainer$" + gt, bt = "__reactEvents$" + gt, xt = "__reactListeners$" + gt, St = "__reactHandles$" + gt, Ct = "__reactResources$" + gt, wt = "__reactMarker$" + gt, Tt = "__reactLoad$" + gt;
	function Et(e) {
		delete e[_t], delete e[vt], delete e[xt], delete e[St];
	}
	function Dt(e) {
		var t;
		if (t = e[_t]) return t;
		for (var n = e.parentNode; n;) {
			if (t = n[yt] || n[_t]) {
				if (n = t.alternate, t.child !== null || n !== null && n.child !== null) for (e = fm(e); e !== null;) {
					if (n = e[_t]) return n;
					e = fm(e);
				}
				return t;
			}
			e = n, n = e.parentNode;
		}
		return null;
	}
	function Ot(e) {
		if (e = e[_t] || e[yt]) {
			var t = e.tag;
			if (t === 5 || t === 6 || t === 13 || t === 31 || t === 26 || t === 27 || t === 3) return e;
		}
		return null;
	}
	function kt(e) {
		var t = e.tag;
		if (t === 5 || t === 26 || t === 27 || t === 6) return e.stateNode;
		throw Error(i(33));
	}
	function At(e) {
		var t = e[Ct];
		return t ||= e[Ct] = {
			hoistableStyles: /* @__PURE__ */ new Map(),
			hoistableScripts: /* @__PURE__ */ new Map()
		}, t;
	}
	function jt(e) {
		e[wt] = !0;
	}
	function Mt(e) {
		e[Tt] = void 0;
	}
	var Nt = /* @__PURE__ */ new Set(), Pt = {};
	function Ft(e, t) {
		It(e, t), It(e + "Capture", t);
	}
	function It(e, t) {
		for (Pt[e] = t, e = 0; e < t.length; e++) Nt.add(t[e]);
	}
	var Lt = RegExp("^[:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD][:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$"), Rt = {}, zt = {};
	function Bt(e) {
		return Me.call(zt, e) ? !0 : Me.call(Rt, e) ? !1 : Lt.test(e) ? zt[e] = !0 : (Rt[e] = !0, !1);
	}
	var W = !1;
	function Vt() {
		var e = W;
		return W = !1, e;
	}
	function Ht(e, t, n) {
		if (Bt(t)) {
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
	function Ut(e, t, n) {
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
	function Wt(e, t, n, r) {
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
	function Gt(e) {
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
	function Kt(e) {
		var t = e.type;
		return (e = e.nodeName) && e.toLowerCase() === "input" && (t === "checkbox" || t === "radio");
	}
	function qt(e, t, n) {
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
	function Jt(e) {
		if (!e._valueTracker) {
			var t = Kt(e) ? "checked" : "value";
			e._valueTracker = qt(e, t, "" + e[t]);
		}
	}
	function Yt(e) {
		if (!e) return !1;
		var t = e._valueTracker;
		if (!t) return !0;
		var n = t.getValue(), r = "";
		return e && (r = Kt(e) ? e.checked ? "true" : "false" : e.value), e = r, e !== n && (t.setValue(e), !0);
	}
	var Xt = /[\n"\\]/g;
	function Zt(e) {
		return e.replace(Xt, function(e) {
			return "\\" + e.charCodeAt(0).toString(16) + " ";
		});
	}
	function Qt(e, t, n, r, i, a, o, s) {
		e.name = "", o != null && typeof o != "function" && typeof o != "symbol" && typeof o != "boolean" ? e.type = o : e.removeAttribute("type"), t == null ? o !== "submit" && o !== "reset" || e.removeAttribute("value") : o === "number" ? (t === 0 && e.value === "" || e.value != t) && (e.value = "" + Gt(t)) : e.value !== "" + Gt(t) && (e.value = "" + Gt(t)), t == null ? n == null ? r != null && e.removeAttribute("value") : en(e, Gt(n)) : o === "number" && e.value == t ? en(e, Gt(e.value)) : en(e, Gt(t)), i == null && a != null && (e.defaultChecked = !!a), i != null && (e.checked = i && typeof i != "function" && typeof i != "symbol"), s != null && typeof s != "function" && typeof s != "symbol" && typeof s != "boolean" ? e.name = "" + Gt(s) : e.removeAttribute("name");
	}
	function $t(e, t, n, r, i, a, o, s) {
		if (a != null && typeof a != "function" && typeof a != "symbol" && typeof a != "boolean" && (e.type = a), t != null || n != null) {
			if (!(a !== "submit" && a !== "reset" || t != null)) {
				Jt(e);
				return;
			}
			n = n == null ? "" : "" + Gt(n), t = t == null ? n : "" + Gt(t), s || t === e.value || (e.value = t), e.defaultValue = t;
		}
		r ??= i, r = typeof r != "function" && typeof r != "symbol" && !!r, e.checked = s ? e.checked : !!r, e.defaultChecked = !!r, o != null && typeof o != "function" && typeof o != "symbol" && typeof o != "boolean" && (e.name = o), Jt(e);
	}
	function en(e, t) {
		e.defaultValue !== "" + t && (e.defaultValue = "" + t);
	}
	function tn(e, t, n, r) {
		if (e = e.options, t) {
			t = {};
			for (var i = 0; i < n.length; i++) t["$" + n[i]] = !0;
			for (n = 0; n < e.length; n++) i = t.hasOwnProperty("$" + e[n].value), e[n].selected !== i && (e[n].selected = i), i && r && (e[n].defaultSelected = !0);
		} else {
			for (n = "" + Gt(n), t = null, i = 0; i < e.length; i++) {
				if (e[i].value === n) {
					e[i].selected = !0, r && (e[i].defaultSelected = !0);
					return;
				}
				t !== null || e[i].disabled || (t = e[i]);
			}
			t !== null && (t.selected = !0);
		}
	}
	function nn(e, t, n) {
		t != null && (t = "" + Gt(t), t !== e.value && (e.value = t), n == null) ? e.defaultValue !== t && (e.defaultValue = t) : e.defaultValue = n == null ? "" : "" + Gt(n);
	}
	function rn(e, t, n, r) {
		if (t == null) {
			if (r != null) {
				if (n != null) throw Error(i(92));
				if (fe(r)) {
					if (1 < r.length) throw Error(i(93));
					r = r[0];
				}
				n = r;
			}
			n ??= "", t = n;
		}
		n = Gt(t), e.defaultValue = n, r = e.textContent, r === n && r !== "" && r !== null && (e.value = r), Jt(e);
	}
	function an(e, t) {
		if (t) {
			var n = e.firstChild;
			if (n && n === e.lastChild && n.nodeType === 3) {
				n.nodeValue = t;
				return;
			}
		}
		e.textContent = t;
	}
	var on = new Set("animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp msAnimationIterationCount msFlex msZoom msFlexGrow msFlexNegative msFlexOrder msFlexPositive msFlexShrink msGridColumn msGridColumnSpan msGridRow msGridRowSpan WebkitAnimationIterationCount WebkitBoxFlex WebKitBoxFlexGroup WebkitBoxOrdinalGroup WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexGrow WebkitFlexPositive WebkitFlexShrink WebkitLineClamp".split(" "));
	function sn(e, t, n) {
		var r = t.indexOf("--") === 0;
		n == null || typeof n == "boolean" || n === "" ? r ? e.setProperty(t, "") : t === "float" ? e.cssFloat = "" : e[t] = "" : r ? e.setProperty(t, n) : typeof n != "number" || n === 0 || on.has(t) ? t === "float" ? e.cssFloat = n : e[t] = ("" + n).trim() : e[t] = n + "px";
	}
	function cn(e, t, n) {
		if (t != null && typeof t != "object") throw Error(i(62));
		if (e = e.style, n != null) {
			for (var r in n) !n.hasOwnProperty(r) || t != null && t.hasOwnProperty(r) || (r.indexOf("--") === 0 ? e.setProperty(r, "") : r === "float" ? e.cssFloat = "" : e[r] = "", W = !0);
			for (var a in t) r = t[a], t.hasOwnProperty(a) && n[a] !== r && (sn(e, a, r), W = !0);
		} else for (var o in t) t.hasOwnProperty(o) && sn(e, o, t[o]);
	}
	function ln(e) {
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
	var un = /* @__PURE__ */ new Map([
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
	]), dn = /^[\u0000-\u001F ]*j[\r\n\t]*a[\r\n\t]*v[\r\n\t]*a[\r\n\t]*s[\r\n\t]*c[\r\n\t]*r[\r\n\t]*i[\r\n\t]*p[\r\n\t]*t[\r\n\t]*:/i;
	function fn(e) {
		return dn.test("" + e) ? "javascript:throw new Error('React has blocked a javascript: URL as a security precaution.')" : e;
	}
	function pn() {}
	var mn = null;
	function hn(e) {
		return e = e.target || e.srcElement || window, e.correspondingUseElement && (e = e.correspondingUseElement), e.nodeType === 3 ? e.parentNode : e;
	}
	var gn = null, _n = null;
	function vn(e) {
		var t = Ot(e);
		if (t && (e = t.stateNode)) {
			var n = e[vt] || null;
			switch (e = t.stateNode, t.type) {
				case "input":
					if (Qt(e, n.value, n.defaultValue, n.defaultValue, n.checked, n.defaultChecked, n.type, n.name), t = n.name, n.type === "radio" && t != null) {
						for (n = e; n.parentNode;) n = n.parentNode;
						for (n = n.querySelectorAll("input[name=\"" + Zt("" + t) + "\"][type=\"radio\"]"), t = 0; t < n.length; t++) {
							var r = n[t];
							if (r !== e && r.form === e.form) {
								var a = r[vt] || null;
								if (!a) throw Error(i(90));
								Qt(r, a.value, a.defaultValue, a.defaultValue, a.checked, a.defaultChecked, a.type, a.name);
							}
						}
						for (t = 0; t < n.length; t++) r = n[t], r.form === e.form && Yt(r);
					}
					break;
				case "textarea":
					nn(e, n.value, n.defaultValue);
					break;
				case "select": t = n.value, t != null && tn(e, !!n.multiple, t, !1);
			}
		}
	}
	var yn = !1;
	function bn(e, t, n) {
		if (yn) return e(t, n);
		yn = !0;
		try {
			return e(t);
		} finally {
			if (yn = !1, (gn !== null || _n !== null) && (Ld(), gn && (t = gn, e = _n, _n = gn = null, vn(t), e))) for (t = 0; t < e.length; t++) vn(e[t]);
		}
	}
	function xn(e, t) {
		var n = e.stateNode;
		if (n === null) return null;
		var r = n[vt] || null;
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
	var Sn = typeof window < "u" && window.document !== void 0 && window.document.createElement !== void 0, Cn = !1;
	if (Sn) try {
		var wn = {};
		Object.defineProperty(wn, "passive", { get: function() {
			Cn = !0;
		} }), window.addEventListener("test", wn, wn), window.removeEventListener("test", wn, wn);
	} catch {
		Cn = !1;
	}
	var Tn = null, En = null, Dn = null;
	function On() {
		if (Dn) return Dn;
		var e, t = En, n = t.length, r, i = "value" in Tn ? Tn.value : Tn.textContent, a = i.length;
		for (e = 0; e < n && t[e] === i[e]; e++);
		var o = n - e;
		for (r = 1; r <= o && t[n - r] === i[a - r]; r++);
		return Dn = i.slice(e, 1 < r ? 1 - r : void 0);
	}
	function kn(e) {
		var t = e.keyCode;
		return "charCode" in e ? (e = e.charCode, e === 0 && t === 13 && (e = 13)) : e = t, e === 10 && (e = 13), 32 <= e || e === 13 ? e : 0;
	}
	function An() {
		return !0;
	}
	function jn() {
		return !1;
	}
	function Mn(e) {
		function t(t, n, r, i, a) {
			for (var o in this._reactName = t, this._targetInst = r, this.type = n, this.nativeEvent = i, this.target = a, this.currentTarget = null, e) e.hasOwnProperty(o) && (t = e[o], this[o] = t ? t(i) : i[o]);
			return this.isDefaultPrevented = (i.defaultPrevented == null ? !1 === i.returnValue : i.defaultPrevented) ? An : jn, this.isPropagationStopped = jn, this;
		}
		return D(t.prototype, {
			preventDefault: function() {
				this.defaultPrevented = !0;
				var e = this.nativeEvent;
				e && (e.preventDefault ? e.preventDefault() : typeof e.returnValue != "unknown" && (e.returnValue = !1), this.isDefaultPrevented = An);
			},
			stopPropagation: function() {
				var e = this.nativeEvent;
				e && (e.stopPropagation ? e.stopPropagation() : typeof e.cancelBubble != "unknown" && (e.cancelBubble = !0), this.isPropagationStopped = An);
			},
			persist: function() {},
			isPersistent: An
		}), t;
	}
	var Nn = {
		eventPhase: 0,
		bubbles: 0,
		cancelable: 0,
		timeStamp: function(e) {
			return e.timeStamp || Date.now();
		},
		defaultPrevented: 0,
		isTrusted: 0
	}, Pn = Mn(Nn), Fn = D({}, Nn, {
		view: 0,
		detail: 0
	}), In = Mn(Fn), Ln, Rn, zn, Bn = D({}, Fn, {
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
		getModifierState: Zn,
		button: 0,
		buttons: 0,
		relatedTarget: function(e) {
			return e.relatedTarget === void 0 ? e.fromElement === e.srcElement ? e.toElement : e.fromElement : e.relatedTarget;
		},
		movementX: function(e) {
			return "movementX" in e ? e.movementX : (e !== zn && (zn && e.type === "mousemove" ? (Ln = e.screenX - zn.screenX, Rn = e.screenY - zn.screenY) : Rn = Ln = 0, zn = e), Ln);
		},
		movementY: function(e) {
			return "movementY" in e ? e.movementY : Rn;
		}
	}), Vn = Mn(Bn), Hn = Mn(D({}, Bn, { dataTransfer: 0 })), Un = Mn(D({}, Fn, { relatedTarget: 0 })), Wn = Mn(D({}, Nn, {
		animationName: 0,
		elapsedTime: 0,
		pseudoElement: 0
	})), Gn = Mn(D({}, Nn, { clipboardData: function(e) {
		return "clipboardData" in e ? e.clipboardData : window.clipboardData;
	} })), Kn = Mn(D({}, Nn, { data: 0 })), qn = {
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
	}, Jn = {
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
	}, Yn = {
		Alt: "altKey",
		Control: "ctrlKey",
		Meta: "metaKey",
		Shift: "shiftKey"
	};
	function Xn(e) {
		var t = this.nativeEvent;
		return t.getModifierState ? t.getModifierState(e) : (e = Yn[e]) ? !!t[e] : !1;
	}
	function Zn() {
		return Xn;
	}
	var Qn = Mn(D({}, Fn, {
		key: function(e) {
			if (e.key) {
				var t = qn[e.key] || e.key;
				if (t !== "Unidentified") return t;
			}
			return e.type === "keypress" ? (e = kn(e), e === 13 ? "Enter" : String.fromCharCode(e)) : e.type === "keydown" || e.type === "keyup" ? Jn[e.keyCode] || "Unidentified" : "";
		},
		code: 0,
		location: 0,
		ctrlKey: 0,
		shiftKey: 0,
		altKey: 0,
		metaKey: 0,
		repeat: 0,
		locale: 0,
		getModifierState: Zn,
		charCode: function(e) {
			return e.type === "keypress" ? kn(e) : 0;
		},
		keyCode: function(e) {
			return e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
		},
		which: function(e) {
			return e.type === "keypress" ? kn(e) : e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
		}
	})), $n = Mn(D({}, Bn, {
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
	})), er = Mn(D({}, Nn, { submitter: 0 })), tr = Mn(D({}, Fn, {
		touches: 0,
		targetTouches: 0,
		changedTouches: 0,
		altKey: 0,
		metaKey: 0,
		ctrlKey: 0,
		shiftKey: 0,
		getModifierState: Zn
	})), nr = Mn(D({}, Nn, {
		propertyName: 0,
		elapsedTime: 0,
		pseudoElement: 0
	})), rr = Mn(D({}, Bn, {
		deltaX: function(e) {
			return "deltaX" in e ? e.deltaX : "wheelDeltaX" in e ? -e.wheelDeltaX : 0;
		},
		deltaY: function(e) {
			return "deltaY" in e ? e.deltaY : "wheelDeltaY" in e ? -e.wheelDeltaY : "wheelDelta" in e ? -e.wheelDelta : 0;
		},
		deltaZ: 0,
		deltaMode: 0
	})), ir = Mn(D({}, Nn, {
		newState: 0,
		oldState: 0,
		source: 0
	})), ar = [
		9,
		13,
		27,
		32
	], or = Sn && "CompositionEvent" in window, sr = null;
	Sn && "documentMode" in document && (sr = document.documentMode);
	var cr = Sn && "TextEvent" in window && !sr, lr = Sn && (!or || sr && 8 < sr && 11 >= sr), G = " ", ur = !1;
	function dr(e, t) {
		switch (e) {
			case "keyup": return ar.indexOf(t.keyCode) !== -1;
			case "keydown": return t.keyCode !== 229;
			case "keypress":
			case "mousedown":
			case "focusout": return !0;
			default: return !1;
		}
	}
	function fr(e) {
		return e = e.detail, typeof e == "object" && "data" in e ? e.data : null;
	}
	var pr = !1;
	function mr(e, t) {
		switch (e) {
			case "compositionend": return fr(t);
			case "keypress": return t.which === 32 ? (ur = !0, G) : null;
			case "textInput": return e = t.data, e === G && ur ? null : e;
			default: return null;
		}
	}
	function hr(e, t) {
		if (pr) return e === "compositionend" || !or && dr(e, t) ? (e = On(), Dn = En = Tn = null, pr = !1, e) : null;
		switch (e) {
			case "paste": return null;
			case "keypress":
				if (!(t.ctrlKey || t.altKey || t.metaKey) || t.ctrlKey && t.altKey) {
					if (t.char && 1 < t.char.length) return t.char;
					if (t.which) return String.fromCharCode(t.which);
				}
				return null;
			case "compositionend": return lr && t.locale !== "ko" ? null : t.data;
			default: return null;
		}
	}
	var gr = {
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
	function _r(e) {
		var t = e && e.nodeName && e.nodeName.toLowerCase();
		return t === "input" ? !!gr[e.type] : t === "textarea";
	}
	function vr(e, t, n, r) {
		gn ? _n ? _n.push(r) : _n = [r] : gn = r, t = qf(t, "onChange"), 0 < t.length && (n = new Pn("onChange", "change", null, n, r), e.push({
			event: n,
			listeners: t
		}));
	}
	var yr = null, br = null;
	function xr(e) {
		Bf(e, 0);
	}
	function Sr(e) {
		if (Yt(kt(e))) return e;
	}
	function Cr(e, t) {
		if (e === "change") return t;
	}
	var wr = !1;
	if (Sn) {
		var Tr;
		if (Sn) {
			var Er = "oninput" in document;
			if (!Er) {
				var Dr = document.createElement("div");
				Dr.setAttribute("oninput", "return;"), Er = typeof Dr.oninput == "function";
			}
			Tr = Er;
		} else Tr = !1;
		wr = Tr && (!document.documentMode || 9 < document.documentMode);
	}
	function Or() {
		yr && (yr.detachEvent("onpropertychange", kr), br = yr = null);
	}
	function kr(e) {
		if (e.propertyName === "value" && Sr(br)) {
			var t = [];
			vr(t, br, e, hn(e)), bn(xr, t);
		}
	}
	function Ar(e, t, n) {
		e === "focusin" ? (Or(), yr = t, br = n, yr.attachEvent("onpropertychange", kr)) : e === "focusout" && Or();
	}
	function jr(e) {
		if (e === "selectionchange" || e === "keyup" || e === "keydown") return Sr(br);
	}
	function Mr(e, t) {
		if (e === "click") return Sr(t);
	}
	function Nr(e, t) {
		if (e === "input" || e === "change") return Sr(t);
	}
	function Pr(e, t) {
		return e === t && (e !== 0 || 1 / e == 1 / t) || e !== e && t !== t;
	}
	var Fr = typeof Object.is == "function" ? Object.is : Pr;
	function Ir(e, t) {
		if (Fr(e, t)) return !0;
		if (typeof e != "object" || !e || typeof t != "object" || !t) return !1;
		var n = Object.keys(e), r = Object.keys(t);
		if (n.length !== r.length) return !1;
		for (r = 0; r < n.length; r++) {
			var i = n[r];
			if (!Me.call(t, i) || !Fr(e[i], t[i])) return !1;
		}
		return !0;
	}
	function Lr(e) {
		if (e ||= typeof document < "u" ? document : void 0, e === void 0) return null;
		try {
			return e.activeElement || e.body;
		} catch {
			return e.body;
		}
	}
	function Rr(e) {
		for (; e && e.firstChild;) e = e.firstChild;
		return e;
	}
	function zr(e, t) {
		var n = Rr(e);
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
			n = Rr(n);
		}
	}
	function Br(e, t) {
		return e && t ? e === t ? !0 : e && e.nodeType === 3 ? !1 : t && t.nodeType === 3 ? Br(e, t.parentNode) : "contains" in e ? e.contains(t) : e.compareDocumentPosition ? !!(e.compareDocumentPosition(t) & 16) : !1 : !1;
	}
	function Vr(e) {
		e = e != null && e.ownerDocument != null && e.ownerDocument.defaultView != null ? e.ownerDocument.defaultView : window;
		for (var t = Lr(e.document); t instanceof e.HTMLIFrameElement;) {
			try {
				var n = typeof t.contentWindow.location.href == "string";
			} catch {
				n = !1;
			}
			if (n) e = t.contentWindow;
			else break;
			t = Lr(e.document);
		}
		return t;
	}
	function Hr(e) {
		var t = e && e.nodeName && e.nodeName.toLowerCase();
		return t && (t === "input" && (e.type === "text" || e.type === "search" || e.type === "tel" || e.type === "url" || e.type === "password") || t === "textarea" || e.contentEditable === "true");
	}
	var Ur = Sn && "documentMode" in document && 11 >= document.documentMode, Wr = null, Gr = null, Kr = null, qr = !1;
	function Jr(e, t, n) {
		var r = n.window === n ? n.document : n.nodeType === 9 ? n : n.ownerDocument;
		qr || Wr == null || Wr !== Lr(r) || (r = Wr, "selectionStart" in r && Hr(r) ? r = {
			start: r.selectionStart,
			end: r.selectionEnd
		} : (r = (r.ownerDocument && r.ownerDocument.defaultView || window).getSelection(), r = {
			anchorNode: r.anchorNode,
			anchorOffset: r.anchorOffset,
			focusNode: r.focusNode,
			focusOffset: r.focusOffset
		}), Kr && Ir(Kr, r) || (Kr = r, r = qf(Gr, "onSelect"), 0 < r.length && (t = new Pn("onSelect", "select", null, t, n), e.push({
			event: t,
			listeners: r
		}), t.target = Wr)));
	}
	function Yr(e, t) {
		var n = {};
		return n[e.toLowerCase()] = t.toLowerCase(), n["Webkit" + e] = "webkit" + t, n["Moz" + e] = "moz" + t, n;
	}
	var Xr = {
		animationend: Yr("Animation", "AnimationEnd"),
		animationiteration: Yr("Animation", "AnimationIteration"),
		animationstart: Yr("Animation", "AnimationStart"),
		transitionrun: Yr("Transition", "TransitionRun"),
		transitionstart: Yr("Transition", "TransitionStart"),
		transitioncancel: Yr("Transition", "TransitionCancel"),
		transitionend: Yr("Transition", "TransitionEnd")
	}, Zr = {}, Qr = {};
	Sn && (Qr = document.createElement("div").style, "AnimationEvent" in window || (delete Xr.animationend.animation, delete Xr.animationiteration.animation, delete Xr.animationstart.animation), "TransitionEvent" in window || delete Xr.transitionend.transition);
	function $r(e) {
		if (Zr[e]) return Zr[e];
		if (!Xr[e]) return e;
		var t = Xr[e], n;
		for (n in t) if (t.hasOwnProperty(n) && n in Qr) return Zr[e] = t[n];
		return e;
	}
	var ei = $r("animationend"), ti = $r("animationiteration"), ni = $r("animationstart"), ri = $r("transitionrun"), ii = $r("transitionstart"), ai = $r("transitioncancel"), oi = $r("transitionend"), si = /* @__PURE__ */ new Map(), ci = "abort auxClick beforeToggle cancel canPlay canPlayThrough click close contextMenu copy cut drag dragEnd dragEnter dragExit dragLeave dragOver dragStart drop durationChange emptied encrypted ended error fullscreenChange fullscreenError gotPointerCapture input invalid keyDown keyPress keyUp load loadedData loadedMetadata loadStart lostPointerCapture mouseDown mouseMove mouseOut mouseOver mouseUp paste pause play playing pointerCancel pointerDown pointerMove pointerOut pointerOver pointerUp progress rateChange reset resize seeked seeking stalled submit suspend timeUpdate touchCancel touchEnd touchStart volumeChange scroll toggle touchMove waiting wheel".split(" ");
	ci.push("scrollEnd");
	function li(e, t) {
		si.set(e, t), Ft(t, [e]);
	}
	var ui = 0;
	function di(e, t) {
		if (e.name != null && e.name !== "auto") return e.name;
		if (t.autoName !== null) return t.autoName;
		e = vd.identifierPrefix;
		var n = ui++;
		return e = "_" + e + "t_" + n.toString(32) + "_", t.autoName = e;
	}
	function fi(e) {
		if (e == null || typeof e == "string") return e;
		var t = null, n = Ed;
		if (n !== null) for (var r = 0; r < n.length; r++) {
			var i = e[n[r]];
			if (i != null) {
				if (i === "none") return "none";
				t = t == null ? i : t + (" " + i);
			}
		}
		return t ?? e.default;
	}
	function pi(e, t) {
		return e = fi(e), t = fi(t), t == null ? e === "auto" ? null : e : t === "auto" ? null : t;
	}
	var mi = typeof reportError == "function" ? reportError : function(e) {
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
	}, hi = [], gi = 0, _i = 0;
	function vi() {
		for (var e = gi, t = _i = gi = 0; t < e;) {
			var n = hi[t];
			hi[t++] = null;
			var r = hi[t];
			hi[t++] = null;
			var i = hi[t];
			hi[t++] = null;
			var a = hi[t];
			if (hi[t++] = null, r !== null && i !== null) {
				var o = r.pending;
				o === null ? i.next = i : (i.next = o.next, o.next = i), r.pending = i;
			}
			a !== 0 && Si(n, i, a);
		}
	}
	function yi(e, t, n, r) {
		hi[gi++] = e, hi[gi++] = t, hi[gi++] = n, hi[gi++] = r, _i |= r, e.lanes |= r, e = e.alternate, e !== null && (e.lanes |= r);
	}
	function bi(e, t, n, r) {
		return yi(e, t, n, r), Ci(e);
	}
	function xi(e, t) {
		return yi(e, null, null, t), Ci(e);
	}
	function Si(e, t, n) {
		e.lanes |= n;
		var r = e.alternate;
		r !== null && (r.lanes |= n);
		for (var i = !1, a = e.return; a !== null;) a.childLanes |= n, r = a.alternate, r !== null && (r.childLanes |= n), a.tag === 22 && (e = a.stateNode, e === null || e._visibility & 1 || (i = !0)), e = a, a = a.return;
		return e.tag === 3 ? (a = e.stateNode, i && t !== null && (i = 31 - Ye(n), e = a.hiddenUpdates, r = e[i], r === null ? e[i] = [t] : r.push(t), t.lane = n | 536870912), a) : null;
	}
	function Ci(e) {
		if (50 < Dd) throw Dd = 0, Od = null, Error(i(185));
		for (var t = e.return; t !== null;) e = t, t = e.return;
		return e.tag === 3 ? e.stateNode : null;
	}
	var wi = {};
	function Ti(e, t, n, r) {
		this.tag = e, this.key = n, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = t, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = r, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
	}
	function Ei(e, t, n, r) {
		return new Ti(e, t, n, r);
	}
	function Di(e) {
		return e = e.prototype, !(!e || !e.isReactComponent);
	}
	function Oi(e, t) {
		var n = e.alternate;
		return n === null ? (n = Ei(e.tag, t, e.key, e.mode), n.elementType = e.elementType, n.type = e.type, n.stateNode = e.stateNode, n.alternate = e, e.alternate = n) : (n.pendingProps = t, n.type = e.type, n.flags = 0, n.subtreeFlags = 0, n.deletions = null), n.flags = e.flags & 0x47f00000, n.childLanes = e.childLanes, n.lanes = e.lanes, n.child = e.child, n.memoizedProps = e.memoizedProps, n.memoizedState = e.memoizedState, n.updateQueue = e.updateQueue, t = e.dependencies, n.dependencies = t === null ? null : {
			lanes: t.lanes,
			firstContext: t.firstContext
		}, n.sibling = e.sibling, n.index = e.index, n.ref = e.ref, n.refCleanup = e.refCleanup, n;
	}
	function ki(e, t) {
		e.flags &= 0x47f00002;
		var n = e.alternate;
		return n === null ? (e.childLanes = 0, e.lanes = t, e.child = null, e.subtreeFlags = 0, e.memoizedProps = null, e.memoizedState = null, e.updateQueue = null, e.dependencies = null, e.stateNode = null) : (e.childLanes = n.childLanes, e.lanes = n.lanes, e.child = n.child, e.subtreeFlags = 0, e.deletions = null, e.memoizedProps = n.memoizedProps, e.memoizedState = n.memoizedState, e.updateQueue = n.updateQueue, e.type = n.type, t = n.dependencies, e.dependencies = t === null ? null : {
			lanes: t.lanes,
			firstContext: t.firstContext
		}), e;
	}
	function Ai(e, t, n, r, a, o) {
		var s = 0;
		if (r = e, typeof r == "function") Di(r) && (s = 1);
		else if (typeof r == "string") s = qm(e, n, ve.current) ? 26 : e === "html" || e === "head" || e === "body" ? 27 : 5;
		else e: switch (r) {
			case ae: return e = Ei(31, n, t, a), e.elementType = ae, e.lanes = o, e;
			case j: return ji(n.children, a, o, t);
			case M:
				s = 8, a |= 24;
				break;
			case ee: return e = Ei(12, n, t, a | 2), e.elementType = ee, e.lanes = o, e;
			case F: return e = Ei(13, n, t, a), e.elementType = F, e.lanes = o, e;
			case ne: return e = Ei(19, n, t, a), e.elementType = ne, e.lanes = o, e;
			case I:
			case se: return e = a | 32, e = Ei(30, n, t, e), e.elementType = se, e.lanes = o, e.stateNode = {
				autoName: null,
				paired: null,
				clones: null,
				ref: null
			}, e;
			default:
				if (typeof r == "object" && r) switch (r.$$typeof) {
					case N:
						s = 10;
						break e;
					case te:
						s = 9;
						break e;
					case P:
						s = 11;
						break e;
					case re:
						s = 14;
						break e;
					case ie:
						s = 16, r = null;
						break e;
				}
				s = 29, n = Error(i(130, e === null ? "null" : typeof e, "")), r = null;
		}
		return t = Ei(s, n, t, a), t.elementType = e, t.type = r, t.lanes = o, t;
	}
	function ji(e, t, n, r) {
		return e = Ei(7, e, r, t), e.lanes = n, e;
	}
	function Mi(e, t, n) {
		return e = Ei(6, e, null, t), e.lanes = n, e;
	}
	function Ni(e) {
		var t = Ei(18, null, null, 0);
		return t.stateNode = e, t;
	}
	function Pi(e, t, n) {
		return t = Ei(4, e.children === null ? [] : e.children, e.key, t), t.lanes = n, t.stateNode = {
			containerInfo: e.containerInfo,
			pendingChildren: null,
			implementation: e.implementation
		}, t;
	}
	var Fi = /* @__PURE__ */ new WeakMap();
	function Ii(e, t) {
		if (typeof e == "object" && e) {
			var n = Fi.get(e);
			return n === void 0 ? (t = {
				value: e,
				source: t,
				stack: je(t)
			}, Fi.set(e, t), t) : n;
		}
		return {
			value: e,
			source: t,
			stack: je(t)
		};
	}
	var Li = [], Ri = 0, zi = null, Bi = 0, Vi = [], Hi = 0, Ui = null, Wi = 1, Gi = "";
	function Ki(e, t) {
		Li[Ri++] = Bi, Li[Ri++] = zi, zi = e, Bi = t;
	}
	function qi(e, t, n) {
		Vi[Hi++] = Wi, Vi[Hi++] = Gi, Vi[Hi++] = Ui, Ui = e;
		var r = Wi;
		e = Gi;
		var i = 32 - Ye(r) - 1;
		r &= ~(1 << i), n += 1;
		var a = 32 - Ye(t) + i;
		if (30 < a) {
			var o = i - i % 5;
			a = (r & (1 << o) - 1).toString(32), r >>= o, i -= o, Wi = 1 << 32 - Ye(t) + i | n << i | r, Gi = a + e;
		} else Wi = 1 << a | n << i | r, Gi = e;
	}
	function Ji(e) {
		e.return !== null && (Ki(e, 1), qi(e, 1, 0));
	}
	function Yi(e) {
		for (; e === zi;) zi = Li[--Ri], Li[Ri] = null, Bi = Li[--Ri], Li[Ri] = null;
		for (; e === Ui;) Ui = Vi[--Hi], Vi[Hi] = null, Gi = Vi[--Hi], Vi[Hi] = null, Wi = Vi[--Hi], Vi[Hi] = null;
	}
	function Xi(e, t) {
		Vi[Hi++] = Wi, Vi[Hi++] = Gi, Vi[Hi++] = Ui, Wi = t.id, Gi = t.overflow, Ui = e;
	}
	var Zi = null, Qi = null, K = !1, $i = null, ea = !1, ta = Error(i(519));
	function na(e) {
		throw ca(Ii(Error(i(418, 1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML", "")), e)), ta;
	}
	function ra(e) {
		var t = e.stateNode, n = e.type, r = e.memoizedProps;
		switch (t[_t] = e, t[vt] = r, n) {
			case "dialog":
				$("cancel", t), $("close", t);
				break;
			case "iframe":
			case "object":
			case "embed":
				$("load", t);
				break;
			case "video":
			case "audio":
				for (n = 0; n < Rf.length; n++) $(Rf[n], t);
				break;
			case "source":
				$("error", t);
				break;
			case "img":
			case "image":
			case "link":
				$("error", t), $("load", t);
				break;
			case "details":
				$("toggle", t);
				break;
			case "input":
				$("invalid", t), $t(t, r.value, r.defaultValue, r.checked, r.defaultChecked, r.type, r.name, !0);
				break;
			case "select":
				$("invalid", t);
				break;
			case "textarea": $("invalid", t), rn(t, r.value, r.defaultValue, r.children);
		}
		n = r.children, typeof n != "string" && typeof n != "number" && typeof n != "bigint" || t.textContent === "" + n || !0 === r.suppressHydrationWarning || $f(t.textContent, n) ? (r.popover != null && ($("beforetoggle", t), $("toggle", t)), r.onScroll != null && $("scroll", t), r.onScrollEnd != null && $("scrollend", t), r.onClick != null && (t.onclick = pn), t = !0) : t = !1, t || na(e, !0);
	}
	function ia(e) {
		for (Zi = e.return; Zi;) switch (Zi.tag) {
			case 5:
			case 31:
			case 13:
				ea = !1;
				return;
			case 27:
			case 3:
				ea = !0;
				return;
			default: Zi = Zi.return;
		}
	}
	function aa(e) {
		if (e !== Zi) return !1;
		if (!K) return ia(e), K = !0, !1;
		var t = e.tag, n;
		if ((n = t !== 3 && t !== 27) && ((n = t === 5) && (n = e.type, n = n === "form" || n === "button" || pp(e.type, e.memoizedProps)), n = !n), n && Qi && na(e), ia(e), t === 13) {
			if (e = e.memoizedState, e = e === null ? null : e.dehydrated, !e) throw Error(i(317));
			Qi = dm(e);
		} else if (t === 31) {
			if (e = e.memoizedState, e = e === null ? null : e.dehydrated, !e) throw Error(i(317));
			Qi = dm(e);
		} else t === 27 ? (t = Qi, Sp(e.type) ? (e = um, um = null, Qi = e) : Qi = t) : Qi = Zi ? lm(e.stateNode.nextSibling) : null;
		return !0;
	}
	function oa() {
		Qi = Zi = null, K = !1;
	}
	function sa() {
		var e = $i;
		return e !== null && (ud === null ? ud = e : ud.push.apply(ud, e), $i = null), e;
	}
	function ca(e) {
		$i === null ? $i = [e] : $i.push(e);
	}
	var la = ge(null), ua = null, da = null;
	function fa(e, t, n) {
		B(la, t._currentValue), t._currentValue = n;
	}
	function pa(e) {
		e._currentValue = la.current, _e(la);
	}
	function ma(e, t, n) {
		for (; e !== null;) {
			var r = e.alternate;
			if ((e.childLanes & t) === t ? r !== null && (r.childLanes & t) !== t && (r.childLanes |= t) : (e.childLanes |= t, r !== null && (r.childLanes |= t)), e === n) break;
			e = e.return;
		}
	}
	function ha(e, t, n, r) {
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
						o.lanes |= n, c = o.alternate, c !== null && (c.lanes |= n), ma(o.return, n, e), r || (s = null);
						break e;
					}
					o = c.next;
				}
			} else if (a.tag === 18) {
				if (s = a.return, s === null) throw Error(i(341));
				s.lanes |= n, o = s.alternate, o !== null && (o.lanes |= n), ma(s, n, e), s = null;
			} else a.tag === 13 && a.memoizedState !== null && a.memoizedState.dehydrated === null ? (a.lanes |= n, s = a.alternate, s !== null && (s.lanes |= n), ma(a.return, n, e), s = a.child, s = s === null ? null : s.sibling) : s = a.child;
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
	function ga(e, t, n, r) {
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
					Fr(a.pendingProps.value, s.value) || (e === null ? e = [c] : e.push(c));
				}
			} else if (a === xe.current) {
				if (s = a.alternate, s === null) throw Error(i(387));
				s.memoizedState.memoizedState !== a.memoizedState.memoizedState && (e === null ? e = [sh] : e.push(sh));
			}
			a = a.return;
		}
		return e !== null && ha(t, e, n, r), t.flags |= 262144, e !== null;
	}
	function _a(e) {
		for (e = e.firstContext; e !== null;) {
			if (!Fr(e.context._currentValue, e.memoizedValue)) return !0;
			e = e.next;
		}
		return !1;
	}
	function va(e) {
		ua = e, da = null, e = e.dependencies, e !== null && (e.firstContext = null);
	}
	function ya(e) {
		return xa(ua, e);
	}
	function ba(e, t) {
		return ua === null && va(e), xa(e, t);
	}
	function xa(e, t) {
		var n = t._currentValue;
		if (t = {
			context: t,
			memoizedValue: n,
			next: null
		}, da === null) {
			if (e === null) throw Error(i(308));
			da = t, e.dependencies = {
				lanes: 0,
				firstContext: t
			}, e.flags |= 524288;
		} else da = da.next = t;
		return n;
	}
	var Sa = typeof AbortController < "u" ? AbortController : function() {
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
	}, Ca = t.unstable_scheduleCallback, wa = t.unstable_NormalPriority, Ta = {
		$$typeof: N,
		Consumer: null,
		Provider: null,
		_currentValue: null,
		_currentValue2: null,
		_threadCount: 0
	};
	function Ea() {
		return {
			controller: new Sa(),
			data: /* @__PURE__ */ new Map(),
			refCount: 0
		};
	}
	function Da(e) {
		e.refCount--, e.refCount === 0 && Ca(wa, function() {
			e.controller.abort();
		});
	}
	function Oa(e, t) {
		if (e.pendingLanes & 4194048) {
			var n = e.transitionTypes;
			for (n === null && (n = e.transitionTypes = []), e = 0; e < t.length; e++) {
				var r = t[e];
				n.indexOf(r) === -1 && n.push(r);
			}
		}
	}
	var ka = null;
	function Aa(e) {
		var t = e.transitionTypes;
		return e.transitionTypes = null, t;
	}
	var ja = null, Ma = 0, Na = 0, Pa = null;
	function Fa(e, t) {
		if (ja === null) {
			var n = ja = [];
			Ma = 0, Na = Nf(), Pa = {
				status: "pending",
				value: void 0,
				then: function(e) {
					n.push(e);
				}
			};
		}
		return Ma++, t.then(Ia, Ia), t;
	}
	function Ia() {
		if (--Ma === 0 && (ka = null, ja !== null)) {
			Pa !== null && (Pa.status = "fulfilled");
			var e = ja;
			ja = null, Na = 0, Pa = null;
			for (var t = 0; t < e.length; t++) (0, e[t])();
		}
	}
	function La(e, t) {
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
	var Ra = R.S;
	R.S = function(e, t) {
		if (pd = Le(), typeof t == "object" && t && typeof t.then == "function" && Fa(e, t), ka !== null) for (var n = yf; n !== null;) Oa(n, ka), n = n.next;
		if (n = e.types, n !== null) {
			for (var r = yf; r !== null;) Oa(r, n), r = r.next;
			if (Na !== 0) {
				r = ka, r === null && (r = ka = []);
				for (var i = 0; i < n.length; i++) {
					var a = n[i];
					r.indexOf(a) === -1 && r.push(a);
				}
			}
		}
		Ra !== null && Ra(e, t);
	};
	var za = ge(null);
	function Ba() {
		var e = za.current;
		return e === null ? Xu.pooledCache : e;
	}
	function Va(e, t) {
		t === null ? B(za, za.current) : B(za, t.pool);
	}
	function Ha() {
		var e = Ba();
		return e === null ? null : {
			parent: Ta._currentValue,
			pool: e
		};
	}
	var Ua = Error(i(460)), Wa = Error(i(474)), Ga = Error(i(542)), Ka = { then: function() {} };
	function qa(e) {
		return e = e.status, e === "fulfilled" || e === "rejected";
	}
	function Ja(e, t, n) {
		switch (n = e[n], n === void 0 ? e.push(t) : n !== t && (t.then(pn, pn), t = n), t.status) {
			case "fulfilled": return t.value;
			case "rejected": throw e = t.reason, Qa(e), e === void 0 && !("reason" in t) ? Error(i(600)) : e;
			default:
				if (typeof t.status == "string") t.then(pn, pn);
				else {
					if (e = Xu, e !== null && 100 < e.shellSuspendCounter) throw Error(i(482));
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
					case "rejected": throw e = t.reason, Qa(e), e;
				}
				throw Xa = t, Ua;
		}
	}
	function Ya(e) {
		try {
			return (0, e._init)(e._payload);
		} catch (e) {
			throw typeof e == "object" && e && typeof e.then == "function" ? (Xa = e, Ua) : e;
		}
	}
	var Xa = null;
	function Za() {
		if (Xa === null) throw Error(i(459));
		var e = Xa;
		return Xa = null, e;
	}
	function Qa(e) {
		if (e === Ua || e === Ga) throw Error(i(483));
	}
	var $a = null, eo = 0;
	function to(e) {
		var t = eo;
		return eo += 1, $a === null && ($a = []), Ja($a, e, t);
	}
	function no(e, t) {
		t = t.props.ref, e.ref = t === void 0 ? null : t;
	}
	function ro(e, t) {
		throw t.$$typeof === O ? Error(i(525)) : (e = Object.prototype.toString.call(t), Error(i(31, e === "[object Object]" ? "object with keys {" + Object.keys(t).join(", ") + "}" : e)));
	}
	function io(e) {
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
			return e = Oi(e, t), e.index = 0, e.sibling = null, e;
		}
		function o(t, n, r) {
			return t.index = r, e ? (r = t.alternate, r === null ? (t.flags |= 0x8000002, n) : (r = r.index, r < n ? (t.flags |= 2, n) : r)) : (t.flags |= 1048576, n);
		}
		function s(t) {
			return e && t.alternate === null && (t.flags |= 0x8000002), t;
		}
		function c(e, t, n, r) {
			return t === null || t.tag !== 6 ? (t = Mi(n, e.mode, r), t.return = e, t) : (t = a(t, n), t.return = e, t);
		}
		function l(e, t, n, r) {
			var i = n.type;
			return i === j ? (e = d(e, t, n.props.children, r, n.key), no(e, n), e) : t !== null && (t.elementType === i || typeof i == "object" && i && i.$$typeof === ie && Ya(i) === t.type) ? (t = a(t, n.props), no(t, n), t.return = e, t) : (t = Ai(n.type, n.key, n.props, null, e.mode, r), no(t, n), t.return = e, t);
		}
		function u(e, t, n, r) {
			return t === null || t.tag !== 4 || t.stateNode.containerInfo !== n.containerInfo || t.stateNode.implementation !== n.implementation ? (t = Pi(n, e.mode, r), t.return = e, t) : (t = a(t, n.children || []), t.return = e, t);
		}
		function d(e, t, n, r, i) {
			return t === null || t.tag !== 7 ? (t = ji(n, e.mode, r, i), t.return = e, t) : (t = a(t, n), t.return = e, t);
		}
		function f(e, t, n) {
			if (typeof t == "string" && t !== "" || typeof t == "number" || typeof t == "bigint") return t = Mi("" + t, e.mode, n), t.return = e, t;
			if (typeof t == "object" && t) {
				switch (t.$$typeof) {
					case k: return n = Ai(t.type, t.key, t.props, null, e.mode, n), no(n, t), n.return = e, n;
					case A: return t = Pi(t, e.mode, n), t.return = e, t;
					case ie: return t = Ya(t), f(e, t, n);
				}
				if (fe(t) || L(t)) return t = ji(t, e.mode, n, null), t.return = e, t;
				if (typeof t.then == "function") return f(e, to(t), n);
				if (t.$$typeof === N) return f(e, ba(e, t), n);
				ro(e, t);
			}
			return null;
		}
		function p(e, t, n, r) {
			var i = t === null ? null : t.key;
			if (typeof n == "string" && n !== "" || typeof n == "number" || typeof n == "bigint") return i === null ? c(e, t, "" + n, r) : null;
			if (typeof n == "object" && n) {
				switch (n.$$typeof) {
					case k: return n.key === i ? l(e, t, n, r) : null;
					case A: return n.key === i ? u(e, t, n, r) : null;
					case ie: return n = Ya(n), p(e, t, n, r);
				}
				if (fe(n) || L(n)) return i === null ? d(e, t, n, r, null) : null;
				if (typeof n.then == "function") return p(e, t, to(n), r);
				if (n.$$typeof === N) return p(e, t, ba(e, n), r);
				ro(e, n);
			}
			return null;
		}
		function m(e, t, n, r, i) {
			if (typeof r == "string" && r !== "" || typeof r == "number" || typeof r == "bigint") return e = e.get(n) || null, c(t, e, "" + r, i);
			if (typeof r == "object" && r) {
				switch (r.$$typeof) {
					case k: return e = e.get(r.key === null ? n : r.key) || null, l(t, e, r, i);
					case A: return e = e.get(r.key === null ? n : r.key) || null, u(t, e, r, i);
					case ie: return r = Ya(r), m(e, t, n, r, i);
				}
				if (fe(r) || L(r)) return e = e.get(n) || null, d(t, e, r, i, null);
				if (typeof r.then == "function") return m(e, t, n, to(r), i);
				if (r.$$typeof === N) return m(e, t, n, ba(t, r), i);
				ro(t, r);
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
			if (h === s.length) return n(i, d), K && Ki(i, h), l;
			if (d === null) {
				for (; h < s.length; h++) d = f(i, s[h], c), d !== null && (a = o(d, a, h), u === null ? l = d : u.sibling = d, u = d);
				return K && Ki(i, h), l;
			}
			for (d = r(d); h < s.length; h++) g = m(d, i, h, s[h], c), g !== null && (e && (_ = g.alternate, _ !== null && d.delete(_.key === null ? h : _.key)), a = o(g, a, h), u === null ? l = g : u.sibling = g, u = g);
			return e && d.forEach(function(e) {
				return t(i, e);
			}), K && Ki(i, h), l;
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
			if (v.done) return n(a, h), K && Ki(a, g), u;
			if (h === null) {
				for (; !v.done; g++, v = c.next()) v = f(a, v.value, l), v !== null && (s = o(v, s, g), d === null ? u = v : d.sibling = v, d = v);
				return K && Ki(a, g), u;
			}
			for (h = r(h); !v.done; g++, v = c.next()) v = m(h, a, g, v.value, l), v !== null && (e && (_ = v.alternate, _ !== null && h.delete(_.key === null ? g : _.key)), s = o(v, s, g), d === null ? u = v : d.sibling = v, d = v);
			return e && h.forEach(function(e) {
				return t(a, e);
			}), K && Ki(a, g), u;
		}
		function _(e, r, o, c) {
			if (typeof o == "object" && o && o.type === j && o.key === null && o.props.ref === void 0 && (o = o.props.children), typeof o == "object" && o) {
				switch (o.$$typeof) {
					case k:
						e: {
							for (var l = o.key; r !== null;) {
								if (r.key === l) {
									if (l = o.type, l === j) {
										if (r.tag === 7) {
											n(e, r.sibling), c = a(r, o.props.children), no(c, o), c.return = e, e = c;
											break e;
										}
									} else if (r.elementType === l || typeof l == "object" && l && l.$$typeof === ie && Ya(l) === r.type) {
										n(e, r.sibling), c = a(r, o.props), no(c, o), c.return = e, e = c;
										break e;
									}
									n(e, r);
									break;
								}
								t(e, r), r = r.sibling;
							}
							o.type === j ? (c = ji(o.props.children, e.mode, c, o.key), no(c, o), c.return = e, e = c) : (c = Ai(o.type, o.key, o.props, null, e.mode, c), no(c, o), c.return = e, e = c);
						}
						return s(e);
					case A:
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
							c = Pi(o, e.mode, c), c.return = e, e = c;
						}
						return s(e);
					case ie: return o = Ya(o), _(e, r, o, c);
				}
				if (fe(o)) return h(e, r, o, c);
				if (L(o)) {
					if (l = L(o), typeof l != "function") throw Error(i(150));
					return o = l.call(o), g(e, r, o, c);
				}
				if (typeof o.then == "function") return _(e, r, to(o), c);
				if (o.$$typeof === N) return _(e, r, ba(e, o), c);
				ro(e, o);
			}
			return typeof o == "string" && o !== "" || typeof o == "number" || typeof o == "bigint" ? (o = "" + o, r !== null && r.tag === 6 ? (n(e, r.sibling), c = a(r, o), c.return = e, e = c) : (n(e, r), c = Mi(o, e.mode, c), c.return = e, e = c), s(e)) : n(e, r);
		}
		return function(e, t, n, r) {
			try {
				eo = 0;
				var i = _(e, t, n, r);
				return $a = null, i;
			} catch (t) {
				if (t === Ua || t === Ga) throw t;
				var a = Ei(29, t, null, e.mode);
				return a.lanes = r, a.return = e, a;
			}
		};
	}
	var ao = io(!0), oo = io(!1), so = !1;
	function co(e) {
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
	function lo(e, t) {
		e = e.updateQueue, t.updateQueue === e && (t.updateQueue = {
			baseState: e.baseState,
			firstBaseUpdate: e.firstBaseUpdate,
			lastBaseUpdate: e.lastBaseUpdate,
			shared: e.shared,
			callbacks: null
		});
	}
	function uo(e) {
		return {
			lane: e,
			tag: 0,
			payload: null,
			callback: null,
			next: null
		};
	}
	function fo(e, t, n) {
		var r = e.updateQueue;
		if (r === null) return null;
		if (r = r.shared, X & 2) {
			var i = r.pending;
			return i === null ? t.next = t : (t.next = i.next, i.next = t), r.pending = t, t = Ci(e), Si(e, null, n), t;
		}
		return yi(e, r, t, n), Ci(e);
	}
	function po(e, t, n) {
		if (t = t.updateQueue, t !== null && (t = t.shared, n & 4194048)) {
			var r = t.lanes;
			r &= e.pendingLanes, n |= r, t.lanes = n, dt(e, n);
		}
	}
	function mo(e, t) {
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
	var ho = !1;
	function go() {
		if (ho) {
			var e = Pa;
			if (e !== null) throw e;
		}
	}
	function _o(e, t, n, r) {
		ho = !1;
		var i = e.updateQueue;
		so = !1;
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
				if (p ? (Q & f) === f : (r & f) === f) {
					f !== 0 && f === Na && (ho = !0), u !== null && (u = u.next = {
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
								d = D({}, d, f);
								break e;
							case 2: so = !0;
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
			u === null && (c = d), i.baseState = c, i.firstBaseUpdate = l, i.lastBaseUpdate = u, a === null && (i.shared.lanes = 0), id |= o, e.lanes = o, e.memoizedState = d;
		}
	}
	function vo(e, t) {
		if (typeof e != "function") throw Error(i(191, e));
		e.call(t);
	}
	function yo(e, t) {
		var n = e.callbacks;
		if (n !== null) for (e.callbacks = null, e = 0; e < n.length; e++) vo(n[e], t);
	}
	var bo = ge(null), xo = ge(0);
	function So(e, t) {
		e = nd, B(xo, e), B(bo, t), nd = e | t.baseLanes;
	}
	function Co() {
		B(xo, nd), B(bo, bo.current);
	}
	function wo() {
		nd = xo.current, _e(bo), _e(xo);
	}
	var To = ge(null), Eo = null;
	function Do(e) {
		var t = e.alternate;
		B(Mo, Mo.current & 1), B(To, e), Eo === null && (t === null || bo.current !== null || t.memoizedState !== null) && (Eo = e);
	}
	function Oo(e) {
		B(Mo, Mo.current), B(To, e), Eo === null && (Eo = e);
	}
	function ko(e) {
		e.tag === 22 ? (B(Mo, Mo.current), B(To, e), Eo === null && (Eo = e)) : Ao();
	}
	function Ao() {
		B(Mo, Mo.current), B(To, To.current);
	}
	function jo(e) {
		_e(To), Eo === e && (Eo = null), _e(Mo);
	}
	var Mo = ge(0);
	function No(e, t) {
		B(To, To.current), B(Mo, t);
	}
	function Po(e) {
		_e(Mo), _e(To), Eo === e && (Eo = null);
	}
	function Fo(e) {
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
	var Io = 0, q = null, J = null, Lo = null, Ro = !1, zo = !1, Bo = !1, Vo = 0, Ho = 0, Uo = null, Wo = 0;
	function Go() {
		throw Error(i(321));
	}
	function Ko(e, t) {
		if (t === null) return !1;
		for (var n = 0; n < t.length && n < e.length; n++) if (!Fr(e[n], t[n])) return !1;
		return !0;
	}
	function qo(e, t, n, r, i, a) {
		return Io = a, q = t, t.memoizedState = null, t.updateQueue = null, t.lanes = 0, R.H = e === null || e.memoizedState === null ? uc : dc, Bo = !1, a = n(r, i), Bo = !1, zo && (a = Yo(t, n, r, i)), Jo(e), a;
	}
	function Jo(e) {
		R.H = lc;
		var t = J !== null && J.next !== null;
		if (Io = 0, Lo = J = q = null, Ro = !1, Ho = 0, Uo = null, t) throw Error(i(300));
		e === null || Oc || (e = e.dependencies, e !== null && _a(e) && (Oc = !0));
	}
	function Yo(e, t, n, r) {
		q = e;
		var a = 0;
		do {
			if (zo && (Uo = null), Ho = 0, zo = !1, 25 <= a) throw Error(i(301));
			if (a += 1, Lo = J = null, e.updateQueue != null) {
				var o = e.updateQueue;
				o.lastEffect = null, o.events = null, o.stores = null, o.memoCache != null && (o.memoCache.index = 0);
			}
			R.H = fc, o = t(n, r);
		} while (zo);
		return o;
	}
	function Xo() {
		var e = R.H, t = e.useState()[0];
		return t = typeof t.then == "function" ? rs(t) : t, e = e.useState()[0], (J === null ? null : J.memoizedState) !== e && (q.flags |= 1024), t;
	}
	function Zo() {
		var e = Vo !== 0;
		return Vo = 0, e;
	}
	function Qo(e, t, n) {
		t.updateQueue = e.updateQueue, t.flags &= -2053, e.lanes &= ~n;
	}
	function $o(e) {
		if (Ro) {
			for (e = e.memoizedState; e !== null;) {
				var t = e.queue;
				t !== null && (t.pending = null), e = e.next;
			}
			Ro = !1;
		}
		Io = 0, Lo = J = q = null, zo = !1, Ho = Vo = 0, Uo = null;
	}
	function es() {
		var e = {
			memoizedState: null,
			baseState: null,
			baseQueue: null,
			queue: null,
			next: null
		};
		return Lo === null ? q.memoizedState = Lo = e : Lo = Lo.next = e, Lo;
	}
	function ts() {
		if (J === null) {
			var e = q.alternate;
			e = e === null ? null : e.memoizedState;
		} else e = J.next;
		var t = Lo === null ? q.memoizedState : Lo.next;
		if (t !== null) Lo = t, J = e;
		else {
			if (e === null) throw q.alternate === null ? Error(i(467)) : Error(i(310));
			J = e, e = {
				memoizedState: J.memoizedState,
				baseState: J.baseState,
				baseQueue: J.baseQueue,
				queue: J.queue,
				next: null
			}, Lo === null ? q.memoizedState = Lo = e : Lo = Lo.next = e;
		}
		return Lo;
	}
	function ns() {
		return {
			lastEffect: null,
			events: null,
			stores: null,
			memoCache: null
		};
	}
	function rs(e) {
		var t = Ho;
		return Ho += 1, Uo === null && (Uo = []), e = Ja(Uo, e, t), t = q, (Lo === null ? t.memoizedState : Lo.next) === null && (t = t.alternate, R.H = t === null || t.memoizedState === null ? uc : dc), e;
	}
	function is(e) {
		if (typeof e == "object" && e) {
			if (typeof e.then == "function") return rs(e);
			if (e.$$typeof === ce) return;
			if (e.$$typeof === N) return ya(e);
		}
		throw Error(i(438, String(e)));
	}
	function as(e) {
		var t = null, n = q.updateQueue;
		if (n !== null && (t = n.memoCache), t == null) {
			var r = q.alternate;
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
		}, n === null && (n = ns(), q.updateQueue = n), n.memoCache = t, n = t.data[t.index], n === void 0) for (n = t.data[t.index] = Array(e), r = 0; r < e; r++) n[r] = oe;
		return t.index++, n;
	}
	function os(e, t) {
		return typeof t == "function" ? t(e) : t;
	}
	function ss(e) {
		return cs(ts(), J, e);
	}
	function cs(e, t, n) {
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
				if (f === u.lane ? (Io & f) === f : (Q & f) === f) {
					var p = u.revertLane;
					if (p === 0) l !== null && (l = l.next = {
						lane: 0,
						revertLane: 0,
						gesture: null,
						action: u.action,
						hasEagerState: u.hasEagerState,
						eagerState: u.eagerState,
						next: null
					}), f === Na && (d = !0);
					else if ((Io & p) === p) {
						u = u.next, p === Na && (d = !0);
						continue;
					} else f = {
						lane: 0,
						revertLane: u.revertLane,
						gesture: null,
						action: u.action,
						hasEagerState: u.hasEagerState,
						eagerState: u.eagerState,
						next: null
					}, l === null ? (c = l = f, s = o) : l = l.next = f, q.lanes |= p, id |= p;
					f = u.action, Bo && n(o, f), o = u.hasEagerState ? u.eagerState : n(o, f);
				} else p = {
					lane: f,
					revertLane: u.revertLane,
					gesture: u.gesture,
					action: u.action,
					hasEagerState: u.hasEagerState,
					eagerState: u.eagerState,
					next: null
				}, l === null ? (c = l = p, s = o) : l = l.next = p, q.lanes |= f, id |= f;
				u = u.next;
			} while (u !== null && u !== t);
			if (l === null ? s = o : l.next = c, !Fr(o, e.memoizedState) && (Oc = !0, d && (n = Pa, n !== null))) throw n;
			e.memoizedState = o, e.baseState = s, e.baseQueue = l, r.lastRenderedState = o;
		}
		return a === null && (r.lanes = 0), [e.memoizedState, r.dispatch];
	}
	function ls(e) {
		var t = ts(), n = t.queue;
		if (n === null) throw Error(i(311));
		n.lastRenderedReducer = e;
		var r = n.dispatch, a = n.pending, o = t.memoizedState;
		if (a !== null) {
			n.pending = null;
			var s = a = a.next;
			do
				o = e(o, s.action), s = s.next;
			while (s !== a);
			Fr(o, t.memoizedState) || (Oc = !0), t.memoizedState = o, t.baseQueue === null && (t.baseState = o), n.lastRenderedState = o;
		}
		return [o, r];
	}
	function us(e, t, n) {
		var r = q, a = ts(), o = K;
		if (o) {
			if (n === void 0) throw Error(i(407));
			n = n();
		} else n = t();
		var s = !Fr((J || a).memoizedState, n);
		if (s && (a.memoizedState = n, Oc = !0), a = a.queue, Fs(ps.bind(null, r, a, e), [e]), e = a.getSnapshot !== t || s || Lo !== null && !!(Lo.memoizedState.tag & 1), As(e ? 9 : 8, { destroy: void 0 }, fs.bind(null, r, a, n, t), null), e) {
			if (r.flags |= 2048, Xu === null) throw Error(i(349));
			o || Io & 127 || ds(r, t, n);
		}
		return n;
	}
	function ds(e, t, n) {
		e.flags |= 16384, e = {
			getSnapshot: t,
			value: n
		}, t = q.updateQueue, t === null ? (t = ns(), q.updateQueue = t, t.stores = [e]) : (n = t.stores, n === null ? t.stores = [e] : n.push(e));
	}
	function fs(e, t, n, r) {
		t.value = n, t.getSnapshot = r, ms(t) && hs(e);
	}
	function ps(e, t, n) {
		return n(function() {
			ms(t) && hs(e);
		});
	}
	function ms(e) {
		var t = e.getSnapshot;
		e = e.value;
		try {
			var n = t();
			return !Fr(e, n);
		} catch {
			return !0;
		}
	}
	function hs(e) {
		var t = xi(e, 2);
		t !== null && Md(t, e, 2);
	}
	function gs(e) {
		var t = es();
		if (typeof e == "function") {
			var n = e;
			if (e = n(), Bo) {
				Je(!0);
				try {
					n();
				} finally {
					Je(!1);
				}
			}
		}
		return t.memoizedState = t.baseState = e, t.queue = {
			pending: null,
			lanes: 0,
			dispatch: null,
			lastRenderedReducer: os,
			lastRenderedState: e
		}, t;
	}
	function _s(e, t, n, r) {
		return e.baseState = n, cs(e, J, typeof r == "function" ? r : os);
	}
	function vs(e, t, n, r, a) {
		if (oc(e)) throw Error(i(485));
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
			R.T === null ? o.isTransition = !1 : n(!0), r(o), n = t.pending, n === null ? (o.next = t.pending = o, ys(t, o)) : (o.next = n.next, t.pending = n.next = o);
		}
	}
	function ys(e, t) {
		var n = t.action, r = t.payload, i = e.state;
		if (t.isTransition) {
			var a = R.T, o = {};
			o.types = a === null ? null : a.types, R.T = o;
			try {
				var s = n(i, r), c = R.S;
				c !== null && c(o, s), bs(e, t, s);
			} catch (n) {
				Ss(e, t, n);
			} finally {
				a !== null && o.types !== null && (a.types = o.types), R.T = a;
			}
		} else try {
			a = n(i, r), bs(e, t, a);
		} catch (n) {
			Ss(e, t, n);
		}
	}
	function bs(e, t, n) {
		typeof n == "object" && n && typeof n.then == "function" ? n.then(function(n) {
			xs(e, t, n);
		}, function(n) {
			return Ss(e, t, n);
		}) : xs(e, t, n);
	}
	function xs(e, t, n) {
		t.status = "fulfilled", t.value = n, Cs(t), e.state = n, t = e.pending, t !== null && (n = t.next, n === t ? e.pending = null : (n = n.next, t.next = n, ys(e, n)));
	}
	function Ss(e, t, n) {
		var r = e.pending;
		if (e.pending = null, r !== null) {
			r = r.next;
			do
				t.status = "rejected", t.reason = n, Cs(t), t = t.next;
			while (t !== r);
		}
		e.action = null;
	}
	function Cs(e) {
		e = e.listeners;
		for (var t = 0; t < e.length; t++) (0, e[t])();
	}
	function ws(e, t) {
		return t;
	}
	function Ts(e, t) {
		if (K) {
			var n = Xu.formState;
			if (n !== null) {
				e: {
					var r = q;
					if (K) {
						if (Qi) {
							t: {
								for (var i = Qi, a = ea; i.nodeType !== 8;) if (!a || (i = lm(i.nextSibling), i === null)) {
									i = null;
									break t;
								}
								a = i.data, i = a === "F!" || a === "F" ? i : null;
							}
							if (i) {
								Qi = lm(i.nextSibling), r = i.data === "F!";
								break e;
							}
						}
						na(r);
					}
					r = !1;
				}
				r && (t = n[0]);
			}
		}
		return n = es(), n.memoizedState = n.baseState = t, r = {
			pending: null,
			lanes: 0,
			dispatch: null,
			lastRenderedReducer: ws,
			lastRenderedState: t
		}, n.queue = r, n = rc.bind(null, q, r), r.dispatch = n, r = gs(!1), a = ac.bind(null, q, !1, r.queue), r = es(), i = {
			state: t,
			dispatch: null,
			action: e,
			pending: null
		}, r.queue = i, n = vs.bind(null, q, i, a, n), i.dispatch = n, r.memoizedState = e, [
			t,
			n,
			!1
		];
	}
	function Es(e) {
		return Ds(ts(), J, e);
	}
	function Ds(e, t, n) {
		if (t = cs(e, t, ws)[0], e = ss(os)[0], typeof t == "object" && t && typeof t.then == "function") try {
			var r = rs(t);
		} catch (e) {
			throw e === Ua ? Ga : e;
		}
		else r = t;
		t = ts();
		var i = t.queue, a = i.dispatch;
		return n !== t.memoizedState && (q.flags |= 2048, As(9, { destroy: void 0 }, Os.bind(null, i, n), null)), [
			r,
			a,
			e
		];
	}
	function Os(e, t) {
		e.action = t;
	}
	function ks(e) {
		var t = ts(), n = J;
		if (n !== null) return Ds(t, n, e);
		ts(), t = t.memoizedState, n = ts();
		var r = n.queue.dispatch;
		return n.memoizedState = e, [
			t,
			r,
			!1
		];
	}
	function As(e, t, n, r) {
		return e = {
			tag: e,
			create: n,
			deps: r,
			inst: t,
			next: null
		}, t = q.updateQueue, t === null && (t = ns(), q.updateQueue = t), n = t.lastEffect, n === null ? t.lastEffect = e.next = e : (r = n.next, n.next = e, e.next = r, t.lastEffect = e), e;
	}
	function js() {
		return ts().memoizedState;
	}
	function Ms(e, t, n, r) {
		var i = es();
		q.flags |= e, i.memoizedState = As(1 | t, { destroy: void 0 }, n, r === void 0 ? null : r);
	}
	function Ns(e, t, n, r) {
		var i = ts();
		r = r === void 0 ? null : r;
		var a = i.memoizedState.inst;
		J !== null && r !== null && Ko(r, J.memoizedState.deps) ? i.memoizedState = As(t, a, n, r) : (q.flags |= e, i.memoizedState = As(1 | t, a, n, r));
	}
	function Ps(e, t) {
		Ms(8390656, 8, e, t);
	}
	function Fs(e, t) {
		Ns(2048, 8, e, t);
	}
	function Is(e) {
		q.flags |= 4;
		var t = q.updateQueue;
		if (t === null) t = ns(), q.updateQueue = t, t.events = [e];
		else {
			var n = t.events;
			n === null ? t.events = [e] : n.push(e);
		}
	}
	function Ls(e) {
		var t = ts().memoizedState;
		return Is({
			ref: t,
			nextImpl: e
		}), function() {
			if (X & 2) throw Error(i(440));
			return t.impl.apply(void 0, arguments);
		};
	}
	function Rs(e, t) {
		return Ns(4, 2, e, t);
	}
	function zs(e, t) {
		return Ns(4, 4, e, t);
	}
	function Bs(e, t) {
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
	function Vs(e, t, n) {
		n = n == null ? null : n.concat([e]), Ns(4, 4, Bs.bind(null, t, e), n);
	}
	function Hs() {}
	function Us(e, t) {
		var n = ts();
		t = t === void 0 ? null : t;
		var r = n.memoizedState;
		return t !== null && Ko(t, r[1]) ? r[0] : (n.memoizedState = [e, t], e);
	}
	function Ws(e, t) {
		var n = ts();
		t = t === void 0 ? null : t;
		var r = n.memoizedState;
		if (t !== null && Ko(t, r[1])) return r[0];
		if (r = e(), Bo) {
			Je(!0);
			try {
				e();
			} finally {
				Je(!1);
			}
		}
		return n.memoizedState = [r, t], r;
	}
	function Gs(e, t, n) {
		return n === void 0 || Io & 0x40000000 && !(Q & 261930) ? e.memoizedState = t : (e.memoizedState = n, e = Ad(), q.lanes |= e, id |= e, n);
	}
	function Ks(e, t, n, r) {
		return Fr(n, t) ? n : bo.current === null ? !(Io & 106) || Io & 0x40000000 && !(Q & 261930) ? (Oc = !0, e.memoizedState = n) : (e = Ad(), q.lanes |= e, id |= e, t) : (e = Gs(e, n, r), Fr(e, t) || (Oc = !0), e);
	}
	function qs(e, t, n, r, i) {
		var a = z.p;
		z.p = a !== 0 && 8 > a ? a : 8;
		var o = R.T, s = {};
		s.types = o === null ? null : o.types, R.T = s, ac(e, !1, t, n);
		try {
			var c = i(), l = R.S;
			l !== null && l(s, c), typeof c == "object" && c && typeof c.then == "function" ? ic(e, t, La(c, r), kd(e)) : ic(e, t, r, kd(e));
		} catch (n) {
			ic(e, t, {
				then: function() {},
				status: "rejected",
				reason: n
			}, kd());
		} finally {
			z.p = a, o !== null && s.types !== null && (o.types = s.types), R.T = o;
		}
	}
	function Js() {}
	function Ys(e, t, n, r) {
		if (e.tag !== 5) throw Error(i(476));
		qs(e, Xs(e).queue, t, pe, n === null ? Js : function() {
			return Zs(e), n(r);
		});
	}
	function Xs(e) {
		var t = e.memoizedState;
		if (t !== null) return t;
		t = {
			memoizedState: pe,
			baseState: pe,
			baseQueue: null,
			queue: {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: os,
				lastRenderedState: pe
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
				lastRenderedReducer: os,
				lastRenderedState: n
			},
			next: null
		}, e.memoizedState = t, e = e.alternate, e !== null && (e.memoizedState = t), t;
	}
	function Zs(e) {
		var t = Xs(e);
		t.next === null && (t = e.alternate.memoizedState), ic(e, t.next.queue, {}, kd());
	}
	function Qs() {
		return ya(sh);
	}
	function $s() {
		return ts().memoizedState;
	}
	function ec() {
		return ts().memoizedState;
	}
	function tc(e) {
		for (var t = e.return; t !== null;) {
			switch (t.tag) {
				case 24:
				case 3:
					var n = kd();
					e = uo(n);
					var r = fo(t, e, n);
					r !== null && (Md(r, t, n), po(r, t, n)), t = { cache: Ea() }, e.payload = t;
					return;
			}
			t = t.return;
		}
	}
	function nc(e, t, n) {
		var r = kd();
		n = {
			lane: r,
			revertLane: 0,
			gesture: null,
			action: n,
			hasEagerState: !1,
			eagerState: null,
			next: null
		}, oc(e) ? sc(t, n) : (n = bi(e, t, n, r), n !== null && (Md(n, e, r), cc(n, t, r)));
	}
	function rc(e, t, n) {
		ic(e, t, n, kd());
	}
	function ic(e, t, n, r) {
		var i = {
			lane: r,
			revertLane: 0,
			gesture: null,
			action: n,
			hasEagerState: !1,
			eagerState: null,
			next: null
		};
		if (oc(e)) sc(t, i);
		else {
			var a = e.alternate;
			if (e.lanes === 0 && (a === null || a.lanes === 0) && (a = t.lastRenderedReducer, a !== null)) try {
				var o = t.lastRenderedState, s = a(o, n);
				if (i.hasEagerState = !0, i.eagerState = s, Fr(s, o)) return yi(e, t, i, 0), Xu === null && vi(), !1;
			} catch {}
			if (n = bi(e, t, i, r), n !== null) return Md(n, e, r), cc(n, t, r), !0;
		}
		return !1;
	}
	function ac(e, t, n, r) {
		if (r = {
			lane: 2,
			revertLane: Nf(),
			gesture: null,
			action: r,
			hasEagerState: !1,
			eagerState: null,
			next: null
		}, oc(e)) {
			if (t) throw Error(i(479));
		} else t = bi(e, n, r, 2), t !== null && Md(t, e, 2);
	}
	function oc(e) {
		var t = e.alternate;
		return e === q || t !== null && t === q;
	}
	function sc(e, t) {
		zo = Ro = !0;
		var n = e.pending;
		n === null ? t.next = t : (t.next = n.next, n.next = t), e.pending = t;
	}
	function cc(e, t, n) {
		if (n & 4194048) {
			var r = t.lanes;
			r &= e.pendingLanes, n |= r, t.lanes = n, dt(e, n);
		}
	}
	var lc = {
		readContext: ya,
		use: is,
		useCallback: Go,
		useContext: Go,
		useEffect: Go,
		useImperativeHandle: Go,
		useLayoutEffect: Go,
		useInsertionEffect: Go,
		useMemo: Go,
		useReducer: Go,
		useRef: Go,
		useState: Go,
		useDebugValue: Go,
		useDeferredValue: Go,
		useTransition: Go,
		useSyncExternalStore: Go,
		useId: Go,
		useHostTransitionStatus: Go,
		useFormState: Go,
		useActionState: Go,
		useOptimistic: Go,
		useMemoCache: Go,
		useCacheRefresh: Go,
		useEffectEvent: Go
	}, uc = {
		readContext: ya,
		use: is,
		useCallback: function(e, t) {
			return es().memoizedState = [e, t === void 0 ? null : t], e;
		},
		useContext: ya,
		useEffect: Ps,
		useImperativeHandle: function(e, t, n) {
			n = n == null ? null : n.concat([e]), Ms(4194308, 4, Bs.bind(null, t, e), n);
		},
		useLayoutEffect: function(e, t) {
			return Ms(4194308, 4, e, t);
		},
		useInsertionEffect: function(e, t) {
			Ms(4, 2, e, t);
		},
		useMemo: function(e, t) {
			var n = es();
			t = t === void 0 ? null : t;
			var r = e();
			if (Bo) {
				Je(!0);
				try {
					e();
				} finally {
					Je(!1);
				}
			}
			return n.memoizedState = [r, t], r;
		},
		useReducer: function(e, t, n) {
			var r = es();
			if (n !== void 0) {
				var i = n(t);
				if (Bo) {
					Je(!0);
					try {
						n(t);
					} finally {
						Je(!1);
					}
				}
			} else i = t;
			return r.memoizedState = r.baseState = i, e = {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: e,
				lastRenderedState: i
			}, r.queue = e, e = e.dispatch = nc.bind(null, q, e), [r.memoizedState, e];
		},
		useRef: function(e) {
			var t = es();
			return e = { current: e }, t.memoizedState = e;
		},
		useState: function(e) {
			e = gs(e);
			var t = e.queue, n = rc.bind(null, q, t);
			return t.dispatch = n, [e.memoizedState, n];
		},
		useDebugValue: Hs,
		useDeferredValue: function(e, t) {
			return Gs(es(), e, t);
		},
		useTransition: function() {
			var e = gs(!1);
			return e = qs.bind(null, q, e.queue, !0, !1), es().memoizedState = e, [!1, e];
		},
		useSyncExternalStore: function(e, t, n) {
			var r = q, a = es();
			if (K) {
				if (n === void 0) throw Error(i(407));
				n = n();
			} else {
				if (n = t(), Xu === null) throw Error(i(349));
				Q & 127 || ds(r, t, n);
			}
			a.memoizedState = n;
			var o = {
				value: n,
				getSnapshot: t
			};
			return a.queue = o, Ps(ps.bind(null, r, o, e), [e]), r.flags |= 2048, As(9, { destroy: void 0 }, fs.bind(null, r, o, n, t), null), n;
		},
		useId: function() {
			var e = es(), t = Xu.identifierPrefix;
			if (K) {
				var n = Gi, r = Wi;
				n = (r & ~(1 << 32 - Ye(r) - 1)).toString(32) + n, t = "_" + t + "R_" + n, n = Vo++, 0 < n && (t += "H" + n.toString(32)), t += "_";
			} else n = Wo++, t = "_" + t + "r_" + n.toString(32) + "_";
			return e.memoizedState = t;
		},
		useHostTransitionStatus: Qs,
		useFormState: Ts,
		useActionState: Ts,
		useOptimistic: function(e) {
			var t = es();
			t.memoizedState = t.baseState = e;
			var n = {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: null,
				lastRenderedState: null
			};
			return t.queue = n, t = ac.bind(null, q, !0, n), n.dispatch = t, [e, t];
		},
		useMemoCache: as,
		useCacheRefresh: function() {
			return es().memoizedState = tc.bind(null, q);
		},
		useEffectEvent: function(e) {
			var t = es(), n = { impl: e };
			return t.memoizedState = n, function() {
				if (X & 2) throw Error(i(440));
				return n.impl.apply(void 0, arguments);
			};
		}
	}, dc = {
		readContext: ya,
		use: is,
		useCallback: Us,
		useContext: ya,
		useEffect: Fs,
		useImperativeHandle: Vs,
		useInsertionEffect: Rs,
		useLayoutEffect: zs,
		useMemo: Ws,
		useReducer: ss,
		useRef: js,
		useState: function() {
			return ss(os);
		},
		useDebugValue: Hs,
		useDeferredValue: function(e, t) {
			return Ks(ts(), J.memoizedState, e, t);
		},
		useTransition: function() {
			var e = ss(os)[0], t = ts().memoizedState;
			return [typeof e == "boolean" ? e : rs(e), t];
		},
		useSyncExternalStore: us,
		useId: $s,
		useHostTransitionStatus: Qs,
		useFormState: Es,
		useActionState: Es,
		useOptimistic: function(e, t) {
			return _s(ts(), J, e, t);
		},
		useMemoCache: as,
		useCacheRefresh: ec,
		useEffectEvent: Ls
	}, fc = {
		readContext: ya,
		use: is,
		useCallback: Us,
		useContext: ya,
		useEffect: Fs,
		useImperativeHandle: Vs,
		useInsertionEffect: Rs,
		useLayoutEffect: zs,
		useMemo: Ws,
		useReducer: ls,
		useRef: js,
		useState: function() {
			return ls(os);
		},
		useDebugValue: Hs,
		useDeferredValue: function(e, t) {
			var n = ts();
			return J === null ? Gs(n, e, t) : Ks(n, J.memoizedState, e, t);
		},
		useTransition: function() {
			var e = ls(os)[0], t = ts().memoizedState;
			return [typeof e == "boolean" ? e : rs(e), t];
		},
		useSyncExternalStore: us,
		useId: $s,
		useHostTransitionStatus: Qs,
		useFormState: ks,
		useActionState: ks,
		useOptimistic: function(e, t) {
			var n = ts();
			return J === null ? (n.baseState = e, [e, n.queue.dispatch]) : _s(n, J, e, t);
		},
		useMemoCache: as,
		useCacheRefresh: ec,
		useEffectEvent: Ls
	};
	function pc(e, t, n, r) {
		t = e.memoizedState, n = n(r, t), n = n == null ? t : D({}, t, n), e.memoizedState = n, e.lanes === 0 && (e.updateQueue.baseState = n);
	}
	var mc = {
		enqueueSetState: function(e, t, n) {
			e = e._reactInternals;
			var r = kd(), i = uo(r);
			i.payload = t, n != null && (i.callback = n), t = fo(e, i, r), t !== null && (Md(t, e, r), po(t, e, r));
		},
		enqueueReplaceState: function(e, t, n) {
			e = e._reactInternals;
			var r = kd(), i = uo(r);
			i.tag = 1, i.payload = t, n != null && (i.callback = n), t = fo(e, i, r), t !== null && (Md(t, e, r), po(t, e, r));
		},
		enqueueForceUpdate: function(e, t) {
			e = e._reactInternals;
			var n = kd(), r = uo(n);
			r.tag = 2, t != null && (r.callback = t), t = fo(e, r, n), t !== null && (Md(t, e, n), po(t, e, n));
		}
	};
	function hc(e, t, n, r, i, a, o) {
		return e = e.stateNode, typeof e.shouldComponentUpdate == "function" ? e.shouldComponentUpdate(r, a, o) : t.prototype && t.prototype.isPureReactComponent ? !Ir(n, r) || !Ir(i, a) : !0;
	}
	function gc(e, t, n, r) {
		e = t.state, typeof t.componentWillReceiveProps == "function" && t.componentWillReceiveProps(n, r), typeof t.UNSAFE_componentWillReceiveProps == "function" && t.UNSAFE_componentWillReceiveProps(n, r), t.state !== e && mc.enqueueReplaceState(t, t.state, null);
	}
	function _c(e, t) {
		var n = t;
		if ("ref" in t) for (var r in n = {}, t) r !== "ref" && (n[r] = t[r]);
		if (e = e.defaultProps) for (var i in n === t && (n = D({}, n)), e) n[i] === void 0 && (n[i] = e[i]);
		return n;
	}
	function vc(e) {
		mi(e);
	}
	function yc(e) {
		console.error(e);
	}
	function bc(e) {
		mi(e);
	}
	function xc(e, t) {
		try {
			(0, e.onUncaughtError)(t.value, { componentStack: t.stack });
		} catch (e) {
			setTimeout(function() {
				throw e;
			});
		}
	}
	function Sc(e, t, n) {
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
	function Cc(e, t, n) {
		return n = uo(n), n.tag = 3, n.payload = { element: null }, n.callback = function() {
			xc(e, t);
		}, n;
	}
	function wc(e) {
		return e = uo(e), e.tag = 3, e;
	}
	function Tc(e, t, n, r) {
		var i = n.type.getDerivedStateFromError;
		if (typeof i == "function") {
			var a = r.value;
			e.payload = function() {
				return i(a);
			}, e.callback = function() {
				Sc(t, n, r);
			};
		}
		var o = n.stateNode;
		o !== null && typeof o.componentDidCatch == "function" && (e.callback = function() {
			Sc(t, n, r), typeof i != "function" && (gd === null ? gd = /* @__PURE__ */ new Set([this]) : gd.add(this));
			var e = r.stack;
			this.componentDidCatch(r.value, { componentStack: e === null ? "" : e });
		});
	}
	function Ec(e, t, n, r, a) {
		if (n.flags |= 32768, typeof r == "object" && r && typeof r.then == "function") {
			if (t = n.alternate, t !== null && ga(t, n, a, !0), n = To.current, n !== null) {
				switch (n.tag) {
					case 31:
					case 13:
					case 19: return Eo === null ? Wd() : n.alternate === null && rd === 0 && (rd = 3), n.flags &= -257, n.flags |= 65536, n.lanes = a, r === Ka ? n.flags |= 16384 : (t = n.updateQueue, t === null ? n.updateQueue = /* @__PURE__ */ new Set([r]) : t.add(r), pf(e, r, a)), !1;
					case 22: return n.flags |= 65536, r === Ka ? n.flags |= 16384 : (t = n.updateQueue, t === null ? (t = {
						transitions: null,
						markerInstances: null,
						retryQueue: /* @__PURE__ */ new Set([r])
					}, n.updateQueue = t) : (n = t.retryQueue, n === null ? t.retryQueue = /* @__PURE__ */ new Set([r]) : n.add(r)), pf(e, r, a)), !1;
				}
				throw Error(i(435, n.tag));
			}
			return pf(e, r, a), Wd(), !1;
		}
		if (K) return t = To.current, t === null ? (r !== ta && (t = Error(i(423), { cause: r }), ca(Ii(t, n))), e = e.current.alternate, e.flags |= 65536, a &= -a, e.lanes |= a, r = Ii(r, n), a = Cc(e.stateNode, r, a), mo(e, a), rd !== 4 && (rd = 2)) : (!(t.flags & 65536) && (t.flags |= 256), t.flags |= 65536, t.lanes = a, r !== ta && (e = Error(i(422), { cause: r }), ca(Ii(e, n)))), !1;
		var o = Error(i(520), { cause: r });
		if (o = Ii(o, n), ld === null ? ld = [o] : ld.push(o), rd !== 4 && (rd = 2), t === null) return !0;
		r = Ii(r, n), n = t;
		do {
			switch (n.tag) {
				case 3: return n.flags |= 65536, e = a & -a, n.lanes |= e, e = Cc(n.stateNode, r, e), mo(n, e), !1;
				case 1:
					if (t = n.type, o = n.stateNode, !(n.flags & 128) && (typeof t.getDerivedStateFromError == "function" || o !== null && typeof o.componentDidCatch == "function" && (gd === null || !gd.has(o)))) return n.flags |= 65536, a &= -a, n.lanes |= a, a = wc(a), Tc(a, e, n, r), mo(n, a), !1;
					break;
				case 22: if (n.memoizedState !== null) return n.flags |= 65536, !1;
			}
			n = n.return;
		} while (n !== null);
		return !1;
	}
	var Dc = Error(i(461)), Oc = !1;
	function kc(e, t, n, r) {
		t.child = e === null ? oo(t, null, n, r) : ao(t, e.child, n, r);
	}
	function Ac(e, t, n, r, i) {
		n = n.render;
		var a = t.ref;
		if ("ref" in r) {
			var o = {};
			for (var s in r) s !== "ref" && (o[s] = r[s]);
		} else o = r;
		return va(t), r = qo(e, t, n, o, a, i), s = Zo(), e !== null && !Oc ? (Qo(e, t, i), il(e, t, i)) : (K && s && Ji(t), t.flags |= 1, kc(e, t, r, i), t.child);
	}
	function jc(e, t, n, r, i) {
		if (e === null) {
			var a = n.type;
			return typeof a == "function" && !Di(a) && a.defaultProps === void 0 && n.compare === null ? (t.tag = 15, t.type = a, Mc(e, t, a, r, i)) : (e = Ai(n.type, null, r, t, t.mode, i), e.ref = t.ref, e.return = t, t.child = e);
		}
		if (a = e.child, !al(e, i)) {
			var o = a.memoizedProps;
			if (n = n.compare, n = n === null ? Ir : n, n(o, r) && e.ref === t.ref) return il(e, t, i);
		}
		return t.flags |= 1, e = Oi(a, r), e.ref = t.ref, e.return = t, t.child = e;
	}
	function Mc(e, t, n, r, i) {
		if (e !== null) {
			var a = e.memoizedProps;
			if (Ir(a, r) && e.ref === t.ref) {
				if (Oc = !1, t.pendingProps = r = a, al(e, i)) e.flags & 131072 && (Oc = !0);
				else return t.lanes = e.lanes, il(e, t, i);
			}
		}
		return Bc(e, t, n, r, i);
	}
	function Nc(e, t, n, r) {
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
				return Fc(e, t, a, n, r);
			}
			if (n & 536870912) t.memoizedState = {
				baseLanes: 0,
				cachePool: null
			}, e !== null && Va(t, a === null ? null : a.cachePool), a === null ? Co() : So(t, a), ko(t);
			else return r = t.lanes = 536870912, Fc(e, t, a === null ? n : a.baseLanes | n, n, r);
		} else a === null ? (e !== null && Va(t, null), Co(), Ao()) : (Va(t, a.cachePool), So(t, a), Ao(), t.memoizedState = null);
		return kc(e, t, i, n), t.child;
	}
	function Pc(e, t) {
		return e !== null && e.tag === 22 || t.stateNode !== null || (t.stateNode = {
			_visibility: 1,
			_pendingMarkers: null,
			_retryCache: null,
			_transitions: null
		}), t.sibling;
	}
	function Fc(e, t, n, r, i) {
		var a = Ba();
		return a = a === null ? null : {
			parent: Ta._currentValue,
			pool: a
		}, t.memoizedState = {
			baseLanes: n,
			cachePool: a
		}, e !== null && Va(t, null), Co(), ko(t), e !== null && ga(e, t, r, !0), t.childLanes = i, null;
	}
	function Ic(e, t) {
		return t = Yc({
			mode: t.mode,
			children: t.children
		}, e.mode), t.ref = e.ref, e.child = t, t.return = e, t;
	}
	function Lc(e, t, n) {
		return ao(t, e.child, null, n), e = Ic(t, t.pendingProps), e.flags |= 2, jo(t), t.memoizedState = null, e;
	}
	function Rc(e, t, n) {
		var r = t.pendingProps, a = !!(t.flags & 128);
		if (t.flags &= -129, e === null) {
			if (K) {
				if (r.mode === "hidden") return e = Ic(t, r), t.lanes = 536870912, e.memoizedState = {
					baseLanes: 0,
					cachePool: null
				}, Pc(null, e);
				if (Oo(t), (e = Qi) ? (e = am(e, ea), e = e !== null && e.data === "&" ? e : null, e !== null && (t.memoizedState = {
					dehydrated: e,
					treeContext: Ui === null ? null : {
						id: Wi,
						overflow: Gi
					},
					retryLane: 536870912,
					hydrationErrors: null
				}, n = Ni(e), n.return = t, t.child = n, Zi = t, Qi = null)) : e = null, e === null) throw na(t);
				return t.lanes = 536870912, null;
			}
			return Ic(t, r);
		}
		var o = e.memoizedState;
		if (o !== null) {
			var s = o.dehydrated;
			if (Oo(t), a) {
				if (t.flags & 256) t.flags &= -257, t = Lc(e, t, n);
				else if (t.memoizedState !== null) t.child = e.child, t.flags |= 128, t = null;
				else throw Error(i(558));
			} else if (Oc || ga(e, t, n, !1), a = (n & e.childLanes) !== 0, Oc || a) {
				if (bo.current === null) {
					if (r = Xu, r !== null && (s = U(r, n), s !== 0 && s !== o.retryLane)) throw o.retryLane = s, xi(e, s), Md(r, e, s), Dc;
					Wd();
				}
				t = Lc(e, t, n);
			} else e = o.treeContext, Qi = lm(s.nextSibling), Zi = t, K = !0, $i = null, ea = !1, e !== null && Xi(t, e), t = Ic(t, r), t.flags |= 0x8001000;
			return t;
		}
		return e = Oi(e.child, {
			mode: r.mode,
			children: r.children
		}), e.ref = t.ref, t.child = e, e.return = t, e;
	}
	function zc(e, t) {
		var n = t.ref;
		if (n === null) e !== null && e.ref !== null && (t.flags |= 4194816);
		else {
			if (typeof n != "function" && typeof n != "object") throw Error(i(284));
			(e === null || e.ref !== n) && (t.flags |= 4194816);
		}
	}
	function Bc(e, t, n, r, i) {
		return va(t), n = qo(e, t, n, r, void 0, i), r = Zo(), e !== null && !Oc ? (Qo(e, t, i), il(e, t, i)) : (K && r && Ji(t), t.flags |= 1, kc(e, t, n, i), t.child);
	}
	function Vc(e, t, n, r, i, a) {
		return va(t), t.updateQueue = null, n = Yo(t, r, n, i), Jo(e), r = Zo(), e !== null && !Oc ? (Qo(e, t, a), il(e, t, a)) : (K && r && Ji(t), t.flags |= 1, kc(e, t, n, a), t.child);
	}
	function Hc(e, t, n, r, i) {
		if (va(t), t.stateNode === null) {
			var a = wi, o = n.contextType;
			typeof o == "object" && o && (a = ya(o)), a = new n(r, a), t.memoizedState = a.state !== null && a.state !== void 0 ? a.state : null, a.updater = mc, t.stateNode = a, a._reactInternals = t, a = t.stateNode, a.props = r, a.state = t.memoizedState, a.refs = {}, co(t), o = n.contextType, a.context = typeof o == "object" && o ? ya(o) : wi, a.state = t.memoizedState, o = n.getDerivedStateFromProps, typeof o == "function" && (pc(t, n, o, r), a.state = t.memoizedState), typeof n.getDerivedStateFromProps == "function" || typeof a.getSnapshotBeforeUpdate == "function" || typeof a.UNSAFE_componentWillMount != "function" && typeof a.componentWillMount != "function" || (o = a.state, typeof a.componentWillMount == "function" && a.componentWillMount(), typeof a.UNSAFE_componentWillMount == "function" && a.UNSAFE_componentWillMount(), o !== a.state && mc.enqueueReplaceState(a, a.state, null), _o(t, r, a, i), go(), a.state = t.memoizedState), typeof a.componentDidMount == "function" && (t.flags |= 4194308), r = !0;
		} else if (e === null) {
			a = t.stateNode;
			var s = t.memoizedProps, c = _c(n, s);
			a.props = c;
			var l = a.context, u = n.contextType;
			o = wi, typeof u == "object" && u && (o = ya(u));
			var d = n.getDerivedStateFromProps;
			u = typeof d == "function" || typeof a.getSnapshotBeforeUpdate == "function", s = t.pendingProps !== s, u || typeof a.UNSAFE_componentWillReceiveProps != "function" && typeof a.componentWillReceiveProps != "function" || (s || l !== o) && gc(t, a, r, o), so = !1;
			var f = t.memoizedState;
			a.state = f, _o(t, r, a, i), go(), l = t.memoizedState, s || f !== l || so ? (typeof d == "function" && (pc(t, n, d, r), l = t.memoizedState), (c = so || hc(t, n, c, r, f, l, o)) ? (u || typeof a.UNSAFE_componentWillMount != "function" && typeof a.componentWillMount != "function" || (typeof a.componentWillMount == "function" && a.componentWillMount(), typeof a.UNSAFE_componentWillMount == "function" && a.UNSAFE_componentWillMount()), typeof a.componentDidMount == "function" && (t.flags |= 4194308)) : (typeof a.componentDidMount == "function" && (t.flags |= 4194308), t.memoizedProps = r, t.memoizedState = l), a.props = r, a.state = l, a.context = o, r = c) : (typeof a.componentDidMount == "function" && (t.flags |= 4194308), r = !1);
		} else {
			a = t.stateNode, lo(e, t), o = t.memoizedProps, u = _c(n, o), a.props = u, d = t.pendingProps, f = a.context, l = n.contextType, c = wi, typeof l == "object" && l && (c = ya(l)), s = n.getDerivedStateFromProps, (l = typeof s == "function" || typeof a.getSnapshotBeforeUpdate == "function") || typeof a.UNSAFE_componentWillReceiveProps != "function" && typeof a.componentWillReceiveProps != "function" || (o !== d || f !== c) && gc(t, a, r, c), so = !1, f = t.memoizedState, a.state = f, _o(t, r, a, i), go();
			var p = t.memoizedState;
			o !== d || f !== p || so || e !== null && e.dependencies !== null && _a(e.dependencies) ? (typeof s == "function" && (pc(t, n, s, r), p = t.memoizedState), (u = so || hc(t, n, u, r, f, p, c) || e !== null && e.dependencies !== null && _a(e.dependencies)) ? (l || typeof a.UNSAFE_componentWillUpdate != "function" && typeof a.componentWillUpdate != "function" || (typeof a.componentWillUpdate == "function" && a.componentWillUpdate(r, p, c), typeof a.UNSAFE_componentWillUpdate == "function" && a.UNSAFE_componentWillUpdate(r, p, c)), typeof a.componentDidUpdate == "function" && (t.flags |= 4), typeof a.getSnapshotBeforeUpdate == "function" && (t.flags |= 1024)) : (typeof a.componentDidUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 4), typeof a.getSnapshotBeforeUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 1024), t.memoizedProps = r, t.memoizedState = p), a.props = r, a.state = p, a.context = c, r = u) : (typeof a.componentDidUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 4), typeof a.getSnapshotBeforeUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 1024), r = !1);
		}
		return a = r, zc(e, t), r = !!(t.flags & 128), a || r ? (a = t.stateNode, n = r && typeof n.getDerivedStateFromError != "function" ? null : a.render(), t.flags |= 1, e !== null && r ? (t.child = ao(t, e.child, null, i), t.child = ao(t, null, n, i)) : kc(e, t, n, i), t.memoizedState = a.state, e = t.child) : e = il(e, t, i), e;
	}
	function Uc(e, t, n, r) {
		return oa(), t.flags |= 256, kc(e, t, n, r), t.child;
	}
	var Wc = {
		dehydrated: null,
		treeContext: null,
		retryLane: 0,
		hydrationErrors: null
	};
	function Gc(e) {
		return {
			baseLanes: e,
			cachePool: Ha()
		};
	}
	function Kc(e, t, n) {
		return e = e === null ? 0 : e.childLanes & ~n, t && (e |= sd), e;
	}
	function qc(e, t, n) {
		var r = t.pendingProps, i = !1, a = !!(t.flags & 128), o;
		if ((o = a) || (o = e !== null && e.memoizedState === null ? !1 : !!(Mo.current & 2)), o && (i = !0, t.flags &= -129), o = !!(t.flags & 32), t.flags &= -33, e === null) {
			if (K) {
				if (i ? Do(t) : Ao(), (e = Qi) ? (e = am(e, ea), e = e !== null && e.data !== "&" ? e : null, e !== null && (t.memoizedState = {
					dehydrated: e,
					treeContext: Ui === null ? null : {
						id: Wi,
						overflow: Gi
					},
					retryLane: 536870912,
					hydrationErrors: null
				}, n = Ni(e), n.return = t, t.child = n, Zi = t, Qi = null)) : e = null, e === null) throw na(t);
				return t.lanes = sm(e) ? 32 : 536870912, null;
			}
			return a = r.children, r = r.fallback, i ? (Ao(), i = t.mode, a = Yc({
				mode: "hidden",
				children: a
			}, i), r = ji(r, i, n, null), a.return = t, r.return = t, a.sibling = r, t.child = a, r = t.child, r.memoizedState = Gc(n), r.childLanes = Kc(e, o, n), t.memoizedState = Wc, Pc(null, r)) : (Do(t), Jc(t, a));
		}
		var s = e.memoizedState;
		if (s !== null) {
			var c = s.dehydrated;
			if (c !== null) return Zc(e, t, a, o, r, c, s, n);
		}
		return i ? (Ao(), i = r.fallback, a = t.mode, s = e.child, c = s.sibling, r = Oi(s, {
			mode: "hidden",
			children: r.children
		}), r.subtreeFlags = s.subtreeFlags & 0x47f00000, c === null ? (i = ji(i, a, n, null), i.flags |= 2) : i = Oi(c, i), i.return = t, r.return = t, r.sibling = i, t.child = r, Pc(null, r), r = t.child, i = e.child.memoizedState, i === null ? i = Gc(n) : (a = i.cachePool, a === null ? a = Ha() : (s = Ta._currentValue, a = a.parent === s ? a : {
			parent: s,
			pool: s
		}), i = {
			baseLanes: i.baseLanes | n,
			cachePool: a
		}), r.memoizedState = i, r.childLanes = Kc(e, o, n), t.memoizedState = Wc, Pc(e.child, r)) : (Do(t), n = e.child, e = n.sibling, n = Oi(n, {
			mode: "visible",
			children: r.children
		}), n.return = t, n.sibling = null, e !== null && (o = t.deletions, o === null ? (t.deletions = [e], t.flags |= 16) : o.push(e)), t.child = n, t.memoizedState = null, n);
	}
	function Jc(e, t) {
		return t = Yc({
			mode: "visible",
			children: t
		}, e.mode), t.return = e, e.child = t;
	}
	function Yc(e, t) {
		return e = Ei(22, e, null, t), e.lanes = 0, e;
	}
	function Xc(e, t, n) {
		return ao(t, e.child, null, n), e = Jc(t, t.pendingProps.children), e.flags |= 2, t.memoizedState = null, e;
	}
	function Zc(e, t, n, r, a, o, s, c) {
		if (n) return t.flags & 256 ? (Do(t), t.flags &= -257, Xc(e, t, c)) : t.memoizedState === null ? (Ao(), o = a.fallback, s = t.mode, a = Yc({
			mode: "visible",
			children: a.children
		}, s), o = ji(o, s, c, null), o.flags |= 2, a.return = t, o.return = t, a.sibling = o, t.child = a, ao(t, e.child, null, c), a = t.child, a.memoizedState = Gc(c), a.childLanes = Kc(e, r, c), t.memoizedState = Wc, Pc(null, a)) : (Ao(), t.child = e.child, t.flags |= 128, null);
		if (Do(t), sm(o)) {
			if (r = o.nextSibling && o.nextSibling.dataset, r) var l = r.dgst;
			return r = l, r !== "" && (a = Error(i(419)), a.stack = "", a.digest = r, ca({
				value: a,
				source: null,
				stack: null
			})), Xc(e, t, c);
		}
		if (Oc || ga(e, t, c, !1), r = (c & e.childLanes) !== 0, Oc || r) {
			if (bo.current !== null) return Xc(e, t, c);
			if (r = Xu, r !== null && (a = U(r, c), a !== 0 && a !== s.retryLane)) throw s.retryLane = a, xi(e, a), Md(r, e, a), Dc;
			return om(o) || Wd(), Xc(e, t, c);
		}
		return om(o) ? (t.flags |= 192, t.child = e.child, null) : (e = s.treeContext, Qi = lm(o.nextSibling), Zi = t, K = !0, $i = null, ea = !1, e !== null && Xi(t, e), t = Jc(t, a.children), t.flags |= 0x8001000, t);
	}
	function Qc(e, t, n) {
		e.lanes |= t;
		var r = e.alternate;
		r !== null && (r.lanes |= t), ma(e.return, t, n);
	}
	function $c(e) {
		for (var t = null; e !== null;) {
			var n = e.alternate;
			n !== null && Fo(n) === null && (t = e), e = e.sibling;
		}
		return t;
	}
	function el(e, t, n, r, i, a) {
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
	function tl(e) {
		var t = e.child;
		for (e.child = null; t !== null;) {
			var n = t.sibling;
			t.sibling = e.child, e.child = t, t = n;
		}
	}
	function nl(e, t, n) {
		var r = t.pendingProps, i = r.revealOrder, a = r.tail;
		r = r.children;
		var o = Mo.current;
		if (t.flags & 128) return No(t, o), null;
		var s = !!(o & 2);
		if (s ? (o = o & 1 | 2, t.flags |= 128) : o &= 1, No(t, o), i === "backwards" && e !== null ? (tl(e), kc(e, t, r, n), tl(e)) : kc(e, t, r, n), r = K ? Bi : 0, !s && e !== null && e.flags & 128) e: for (e = t.child; e !== null;) {
			if (e.tag === 13) e.memoizedState !== null && Qc(e, n, t);
			else if (e.tag === 19) Qc(e, n, t);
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
				n = $c(t.child), n === null ? (i = t.child, t.child = null) : (i = n.sibling, n.sibling = null, tl(t)), el(t, !0, i, null, a, r);
				break;
			case "unstable_legacy-backwards":
				for (n = null, i = t.child, t.child = null; i !== null;) {
					if (e = i.alternate, e !== null && Fo(e) === null) {
						t.child = i;
						break;
					}
					e = i.sibling, i.sibling = n, n = i, i = e;
				}
				el(t, !0, n, null, a, r);
				break;
			case "together":
				el(t, !1, null, null, void 0, r);
				break;
			case "independent":
				t.memoizedState = null;
				break;
			default: n = $c(t.child), n === null ? (i = t.child, t.child = null) : (i = n.sibling, n.sibling = null), el(t, !1, i, n, a, r);
		}
		return t.child;
	}
	function rl(e, t, n) {
		var r = t.pendingProps;
		return fa(t, t.type, r.value), kc(e, t, r.children, n), t.child;
	}
	function il(e, t, n) {
		if (e !== null && (t.dependencies = e.dependencies), id |= t.lanes, (n & t.childLanes) === 0) {
			if (e !== null) {
				if (ga(e, t, n, !1), (n & t.childLanes) === 0) return null;
			} else return null;
		}
		if (e !== null && t.child !== e.child) throw Error(i(153));
		if (t.child !== null) {
			for (e = t.child, n = Oi(e, e.pendingProps), t.child = n, n.return = t; e.sibling !== null;) e = e.sibling, n = n.sibling = Oi(e, e.pendingProps), n.return = t;
			n.sibling = null;
		}
		return t.child;
	}
	function al(e, t) {
		return (e.lanes & t) !== 0 || (e = e.dependencies, !!(e !== null && _a(e)));
	}
	function ol(e, t, n) {
		switch (t.tag) {
			case 3:
				Se(t, t.stateNode.containerInfo), fa(t, Ta, e.memoizedState.cache), oa();
				break;
			case 27:
			case 5:
				we(t);
				break;
			case 4:
				Se(t, t.stateNode.containerInfo);
				break;
			case 10:
				fa(t, t.type, t.memoizedProps.value);
				break;
			case 31:
				if (t.memoizedState !== null) return t.flags |= 128, Oo(t), null;
				break;
			case 13:
				var r = t.memoizedState;
				if (r !== null) {
					if (r.dehydrated !== null) return Do(t), t.flags |= 128, null;
					r = ga(e, t, n, !1);
					var i = t.child.childLanes;
					return r || (n & i) !== 0 ? qc(e, t, n) : (Do(t), e = il(e, t, n), e === null ? null : e.sibling);
				}
				Do(t);
				break;
			case 19:
				if (t.flags & 128) return nl(e, t, n);
				if (i = !!(e.flags & 128), r = (n & t.childLanes) !== 0, r ||= (ga(e, t, n, !1), (n & t.childLanes) !== 0), i) {
					if (r) return nl(e, t, n);
					t.flags |= 128;
				}
				if (i = t.memoizedState, i !== null && (i.rendering = null, i.tail = null, i.lastEffect = null), No(t, Mo.current), r) break;
				return null;
			case 22: return t.lanes = 0, Nc(e, t, n, t.pendingProps);
			case 24: fa(t, Ta, e.memoizedState.cache);
		}
		return il(e, t, n);
	}
	function sl(e, t, n) {
		if (e !== null) {
			if (e.memoizedProps !== t.pendingProps) Oc = !0;
			else {
				if (!al(e, n) && !(t.flags & 128)) return Oc = !1, ol(e, t, n);
				Oc = !!(e.flags & 131072);
			}
		} else Oc = !1, K && t.flags & 1048576 && qi(t, Bi, t.index);
		switch (t.lanes = 0, t.tag) {
			case 16:
				e: {
					var r = t.pendingProps;
					if (e = Ya(t.elementType), t.type = e, typeof e == "function") Di(e) ? (r = _c(e, r), t.tag = 1, t = Hc(null, t, e, r, n)) : (t.tag = 0, t = Bc(null, t, e, r, n));
					else {
						if (e != null) {
							var a = e.$$typeof;
							if (a === P) {
								t.tag = 11, t = Ac(null, t, e, r, n);
								break e;
							}
							if (a === re) {
								t.tag = 14, t = jc(null, t, e, r, n);
								break e;
							}
							if (a === N) {
								t.tag = 10, t.type = e, t = rl(null, t, n);
								break e;
							}
						}
						throw t = de(e) || e, Error(i(306, t, ""));
					}
				}
				return t;
			case 0: return Bc(e, t, t.type, t.pendingProps, n);
			case 1: return r = t.type, a = _c(r, t.pendingProps), Hc(e, t, r, a, n);
			case 3:
				e: {
					if (Se(t, t.stateNode.containerInfo), e === null) throw Error(i(387));
					r = t.pendingProps;
					var o = t.memoizedState;
					a = o.element, lo(e, t), _o(t, r, null, n);
					var s = t.memoizedState;
					if (r = s.cache, fa(t, Ta, r), r !== o.cache && ha(t, [Ta], n, !0), go(), r = s.element, o.isDehydrated) {
						if (o = {
							element: r,
							isDehydrated: !1,
							cache: s.cache
						}, t.updateQueue.baseState = o, t.memoizedState = o, t.flags & 256) {
							t = Uc(e, t, r, n);
							break e;
						}
						if (r !== a) {
							a = Ii(Error(i(424)), t), ca(a), t = Uc(e, t, r, n);
							break e;
						}
						for (e = t.stateNode.containerInfo, e = e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, Qi = lm(e.firstChild), Zi = t, K = !0, $i = null, ea = !0, n = oo(t, null, r, n), t.child = n; n;) n.flags = n.flags & -3 | 0x8001000, n = n.sibling;
					} else {
						if (oa(), r === a) {
							t = il(e, t, n);
							break e;
						}
						kc(e, t, r, n);
					}
					t = t.child;
				}
				return t;
			case 26: return zc(e, t), e === null ? (n = Nm(t.type, null, t.pendingProps, null)) ? t.memoizedState = n : K || (t.stateNode = fp(t.type, t.pendingProps, be.current, t)) : t.memoizedState = Nm(t.type, e.memoizedProps, t.pendingProps, e.memoizedState), null;
			case 27: return we(t), e === null && K && (r = t.stateNode = hm(t.type, t.pendingProps, be.current), Zi = t, ea = !0, a = Qi, Sp(t.type) ? (um = a, Qi = lm(r.firstChild)) : Qi = a), kc(e, t, t.pendingProps.children, n), zc(e, t), e === null && (t.flags |= 4194304), t.child;
			case 5: return e === null && K && ((a = r = Qi) && (r = rm(r, t.type, t.pendingProps, ea), r === null ? a = !1 : (t.stateNode = r, Zi = t, Qi = lm(r.firstChild), ea = !1, a = !0)), a || na(t)), we(t), a = t.type, o = t.pendingProps, s = e === null ? null : e.memoizedProps, r = o.children, pp(a, o) ? r = null : s !== null && pp(a, s) && (t.flags |= 32), t.memoizedState !== null && (a = qo(e, t, Xo, null, null, n), sh._currentValue = a), zc(e, t), kc(e, t, r, n), t.child;
			case 6: return e === null && K && ((e = n = Qi) && (n = im(n, t.pendingProps, ea), n === null ? e = !1 : (t.stateNode = n, Zi = t, Qi = null, e = !0)), e || na(t)), null;
			case 13: return qc(e, t, n);
			case 4: return Se(t, t.stateNode.containerInfo), r = t.pendingProps, e === null ? t.child = ao(t, null, r, n) : kc(e, t, r, n), t.child;
			case 11: return Ac(e, t, t.type, t.pendingProps, n);
			case 7: return r = t.pendingProps, zc(e, t), kc(e, t, r, n), t.child;
			case 8:
			case 12: return kc(e, t, t.pendingProps.children, n), t.child;
			case 10: return rl(e, t, n);
			case 9: return a = t.type._context, r = t.pendingProps.children, va(t), a = ya(a), r = r(a), t.flags |= 1, kc(e, t, r, n), t.child;
			case 14: return jc(e, t, t.type, t.pendingProps, n);
			case 15: return Mc(e, t, t.type, t.pendingProps, n);
			case 19: return nl(e, t, n);
			case 31: return Rc(e, t, n);
			case 22: return Nc(e, t, n, t.pendingProps);
			case 24: return va(t), r = ya(Ta), e === null ? (a = Ba(), a === null && (a = Xu, o = Ea(), a.pooledCache = o, o.refCount++, o !== null && (a.pooledCacheLanes |= n), a = o), t.memoizedState = {
				parent: r,
				cache: a
			}, co(t), fa(t, Ta, a)) : ((e.lanes & n) !== 0 && (lo(e, t), _o(t, null, null, n), go()), a = e.memoizedState, o = t.memoizedState, a.parent === r ? (r = o.cache, fa(t, Ta, r), r !== a.cache && ha(t, [Ta], n, !0)) : (a = {
				parent: r,
				cache: r
			}, t.memoizedState = a, t.lanes === 0 && (t.memoizedState = t.updateQueue.baseState = a), fa(t, Ta, r))), kc(e, t, t.pendingProps.children, n), t.child;
			case 30: return t.stateNode === null && (t.stateNode = {
				autoName: null,
				paired: null,
				clones: null,
				ref: null
			}), r = t.pendingProps, r.name != null && r.name !== "auto" ? t.flags |= e === null ? 18882560 : 18874368 : K && Ji(t), e !== null && e.memoizedProps.name !== r.name ? t.flags |= 4194816 : zc(e, t), kc(e, t, r.children, n), t.child;
			case 29: throw t.pendingProps;
		}
		throw Error(i(156, t.tag));
	}
	function cl(e) {
		e.flags |= 4;
	}
	function ll(e, t, n, r, i) {
		var a;
		if ((a = !!(e.mode & 32)) && (a = n === null ? Jm(t, r) : Jm(t, r) && (r.src !== n.src || r.srcSet !== n.srcSet)), a) {
			if (e.flags |= 16777216, (i & 335544128) === i) {
				if (e.stateNode.complete) e.flags |= 8192;
				else if (Vd()) e.flags |= 8192;
				else throw Xa = Ka, Wa;
			}
		} else e.flags &= -16777217;
	}
	function ul(e, t) {
		if (t.type !== "stylesheet" || t.state.loading & 4) e.flags &= -16777217;
		else if (e.flags |= 16777216, !Ym(t)) {
			if (Vd()) e.flags |= 8192;
			else throw Xa = Ka, Wa;
		}
	}
	function dl(e, t) {
		t !== null && (e.flags |= 4), e.flags & 16384 && (t = e.tag === 22 ? 536870912 : ot(), e.lanes |= t, cd |= t);
	}
	function fl(e, t) {
		if (!K) switch (e.tailMode) {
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
	function pl(e) {
		var t = e.alternate !== null && e.alternate.child === e.child, n = 0, r = 0;
		if (t) for (var i = e.child; i !== null;) n |= i.lanes | i.childLanes, r |= i.subtreeFlags & 0x47f00000, r |= i.flags & 0x47f00000, i.return = e, i = i.sibling;
		else for (i = e.child; i !== null;) n |= i.lanes | i.childLanes, r |= i.subtreeFlags, r |= i.flags, i.return = e, i = i.sibling;
		return e.subtreeFlags |= r, e.childLanes = n, t;
	}
	function ml(e, t, n) {
		var r = t.pendingProps;
		switch (Yi(t), t.tag) {
			case 16:
			case 15:
			case 0:
			case 11:
			case 7:
			case 8:
			case 12:
			case 9:
			case 14:
			case 1: return pl(t), null;
			case 3: return n = t.stateNode, r = null, e !== null && (r = e.memoizedState.cache), t.memoizedState.cache !== r && (t.flags |= 2048), pa(Ta), Ce(), n.pendingContext && (n.context = n.pendingContext, n.pendingContext = null), (e === null || e.child === null) && (aa(t) ? cl(t) : e === null || e.memoizedState.isDehydrated && !(t.flags & 256) || (t.flags |= 1024, sa())), pl(t), null;
			case 26:
				var a = t.type, o = t.memoizedState;
				return e === null ? (cl(t), o === null ? (pl(t), ll(t, a, null, r, n)) : (pl(t), ul(t, o))) : o ? o === e.memoizedState ? (pl(t), t.flags &= -16777217) : (cl(t), pl(t), ul(t, o)) : (e = e.memoizedProps, e !== r && cl(t), pl(t), ll(t, a, e, r, n)), null;
			case 27:
				if (Te(t), n = be.current, a = t.type, e !== null && t.stateNode != null) e.memoizedProps !== r && cl(t);
				else {
					if (!r) {
						if (t.stateNode === null) throw Error(i(166));
						return pl(t), t.subtreeFlags &= -33554433, null;
					}
					e = ve.current, aa(t) ? ra(t, e) : (e = hm(a, r, n), t.stateNode = e, cl(t));
				}
				return pl(t), t.subtreeFlags &= -33554433, null;
			case 5:
				if (Te(t), a = t.type, e !== null && t.stateNode != null) e.memoizedProps !== r && cl(t);
				else {
					if (!r) {
						if (t.stateNode === null) throw Error(i(166));
						return pl(t), t.subtreeFlags &= -33554433, null;
					}
					if (o = ve.current, aa(t)) ra(t, o);
					else {
						var s = lp(be.current);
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
						o[_t] = t, o[vt] = r;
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
						r && cl(t);
					}
				}
				return pl(t), t.subtreeFlags &= -33554433, ll(t, t.type, e === null ? null : e.memoizedProps, t.pendingProps, n), null;
			case 6:
				if (e && t.stateNode != null) e.memoizedProps !== r && cl(t);
				else {
					if (typeof r != "string" && t.stateNode === null) throw Error(i(166));
					if (e = be.current, aa(t)) {
						if (e = t.stateNode, n = t.memoizedProps, r = null, a = Zi, a !== null) switch (a.tag) {
							case 27:
							case 5: r = a.memoizedProps;
						}
						e[_t] = t, e = !!(e.nodeValue === n || r !== null && !0 === r.suppressHydrationWarning || $f(e.nodeValue, n)), e || na(t, !0);
					} else e = lp(e).createTextNode(r), e[_t] = t, t.stateNode = e;
				}
				return pl(t), null;
			case 31:
				if (n = t.memoizedState, e === null || e.memoizedState !== null) {
					if (r = aa(t), n !== null) {
						if (e === null) {
							if (!r) throw Error(i(318));
							if (e = t.memoizedState, e = e === null ? null : e.dehydrated, !e) throw Error(i(557));
							e[_t] = t;
						} else oa(), !(t.flags & 128) && (t.memoizedState = null), t.flags |= 4;
						pl(t), e = !1;
					} else n = sa(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = n), e = !0;
					if (!e) return t.flags & 256 ? (jo(t), t) : (jo(t), null);
					if (t.flags & 128) throw Error(i(558));
				}
				return pl(t), null;
			case 13:
				if (r = t.memoizedState, e === null || e.memoizedState !== null && e.memoizedState.dehydrated !== null) {
					if (a = aa(t), r !== null && r.dehydrated !== null) {
						if (e === null) {
							if (!a) throw Error(i(318));
							if (a = t.memoizedState, a = a === null ? null : a.dehydrated, !a) throw Error(i(317));
							a[_t] = t;
						} else oa(), !(t.flags & 128) && (t.memoizedState = null), t.flags |= 4;
						pl(t), a = !1;
					} else a = sa(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = a), a = !0;
					if (!a) return t.flags & 256 ? (jo(t), t) : (jo(t), null);
				}
				return jo(t), t.flags & 128 ? (t.lanes = n, t) : (n = r !== null, e = e !== null && e.memoizedState !== null, n && (r = t.child, a = null, r.alternate !== null && r.alternate.memoizedState !== null && r.alternate.memoizedState.cachePool !== null && (a = r.alternate.memoizedState.cachePool.pool), o = null, r.memoizedState !== null && r.memoizedState.cachePool !== null && (o = r.memoizedState.cachePool.pool), o !== a && (r.flags |= 2048)), n !== e && n && (t.child.flags |= 8192), dl(t, t.updateQueue), pl(t), null);
			case 4: return Ce(), e === null && Uf(t.stateNode.containerInfo), t.flags |= 67108864, pl(t), null;
			case 10: return pa(t.type), pl(t), null;
			case 19:
				if (Po(t), r = t.memoizedState, r === null) return pl(t), null;
				if (a = !!(t.flags & 128), o = r.rendering, o === null) {
					if (a) fl(r, !1);
					else {
						if (rd !== 0 || e !== null && e.flags & 128) for (e = t.child; e !== null;) {
							if (o = Fo(e), o !== null) {
								for (t.flags |= 128, fl(r, !1), e = o.updateQueue, t.updateQueue = e, dl(t, e), t.subtreeFlags = 0, e = n, n = t.child; n !== null;) ki(n, e), n = n.sibling;
								return No(t, Mo.current & 1 | 2), K && Ki(t, r.treeForkCount), t.child;
							}
							e = e.sibling;
						}
						r.tail !== null && Le() > md && (t.flags |= 128, a = !0, fl(r, !1), t.lanes = 4194304);
					}
				} else {
					if (!a) {
						if (e = Fo(o), e !== null) {
							if (t.flags |= 128, a = !0, e = e.updateQueue, t.updateQueue = e, dl(t, e), fl(r, !0), r.tail === null && r.tailMode !== "collapsed" && r.tailMode !== "visible" && !o.alternate && !K) return pl(t), null;
						} else 2 * Le() - r.renderingStartTime > md && n !== 536870912 && (t.flags |= 128, a = !0, fl(r, !1), t.lanes = 4194304);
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
					return r.rendering = e, r.tail = e.sibling, r.renderingStartTime = Le(), e.sibling = null, o = Mo.current, o = a ? o & 1 | 2 : o & 1, r.tailMode === "visible" || r.tailMode === "collapsed" || !n || K ? No(t, o) : (n = o, B(To, t), B(Mo, n), Eo === null && (Eo = t)), K && Ki(t, r.treeForkCount), e;
				}
				return pl(t), null;
			case 22:
			case 23: return jo(t), wo(), r = t.memoizedState !== null, e === null ? r && (t.flags |= 8192) : e.memoizedState !== null !== r && (t.flags |= 8192), r ? n & 536870912 && !(t.flags & 128) && (pl(t), t.subtreeFlags & 6 && (t.flags |= 8192)) : pl(t), n = t.updateQueue, n !== null && dl(t, n.retryQueue), n = null, e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (n = e.memoizedState.cachePool.pool), r = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (r = t.memoizedState.cachePool.pool), r !== n && (t.flags |= 2048), e !== null && _e(za), null;
			case 24: return n = null, e !== null && (n = e.memoizedState.cache), t.memoizedState.cache !== n && (t.flags |= 2048), pa(Ta), pl(t), null;
			case 25: return null;
			case 30: return t.flags |= 33554432, pl(t), null;
		}
		throw Error(i(156, t.tag));
	}
	function hl(e, t) {
		switch (Yi(t), t.tag) {
			case 1: return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 3: return pa(Ta), Ce(), e = t.flags, e & 65536 && !(e & 128) ? (t.flags = e & -65537 | 128, t) : null;
			case 26:
			case 27:
			case 5: return Te(t), null;
			case 31:
				if (t.memoizedState !== null) {
					if (jo(t), t.alternate === null) throw Error(i(340));
					oa();
				}
				return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 13:
				if (jo(t), e = t.memoizedState, e !== null && e.dehydrated !== null) {
					if (t.alternate === null) throw Error(i(340));
					oa();
				}
				return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 19: return Po(t), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, e = t.memoizedState, e !== null && (e.rendering = null, e.tail = null), t.flags |= 4, t) : null;
			case 4: return Ce(), null;
			case 10: return pa(t.type), null;
			case 22:
			case 23: return jo(t), wo(), e !== null && _e(za), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 24: return pa(Ta), null;
			default: return null;
		}
	}
	function gl(e, t) {
		switch (Yi(t), t.tag) {
			case 3:
				pa(Ta), Ce();
				break;
			case 26:
			case 27:
			case 5:
				Te(t);
				break;
			case 4:
				Ce();
				break;
			case 31:
				t.memoizedState !== null && jo(t);
				break;
			case 13:
				jo(t);
				break;
			case 19:
				Po(t);
				break;
			case 10:
				pa(t.type);
				break;
			case 22:
			case 23:
				jo(t), wo(), e !== null && _e(za);
				break;
			case 24: pa(Ta);
		}
	}
	function _l(e, t) {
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
			ff(t, t.return, e);
		}
	}
	function vl(e, t, n) {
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
								ff(i, c, e);
							}
						}
					}
					r = r.next;
				} while (r !== a);
			}
		} catch (e) {
			ff(t, t.return, e);
		}
	}
	function yl(e) {
		var t = e.updateQueue;
		if (t !== null) {
			var n = e.stateNode;
			try {
				yo(t, n);
			} catch (t) {
				ff(e, e.return, t);
			}
		}
	}
	function bl(e, t, n) {
		n.props = _c(e.type, e.memoizedProps), n.state = e.memoizedState;
		try {
			n.componentWillUnmount();
		} catch (n) {
			ff(e, t, n);
		}
	}
	function xl(e, t) {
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
						var i = e.stateNode, a = di(e.memoizedProps, i);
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
			ff(e, t, n);
		}
	}
	function Sl(e, t) {
		var n = e.ref, r = e.refCleanup;
		if (n !== null) {
			if (typeof r == "function") try {
				r();
			} catch (n) {
				ff(e, t, n);
			} finally {
				e.refCleanup = null, e = e.alternate, e != null && (e.refCleanup = null);
			}
			else if (typeof n == "function") try {
				n(null);
			} catch (n) {
				ff(e, t, n);
			}
			else n.current = null;
		}
	}
	function Cl(e, t) {
		if ((e.tag === 5 || e.tag === 27 || e.tag === 6) && e.alternate === null && t !== null) for (var n = 0; n < t.length; n++) em(e.stateNode, t[n]);
	}
	function wl(e) {
		for (var t = e.return; t !== null && (Dl(t) && em(e.stateNode, t.stateNode), !El(t));) t = t.return;
	}
	function Tl(e) {
		for (var t = e.return; t !== null && (Dl(t) && tm(e.stateNode, t.stateNode), !El(t));) t = t.return;
	}
	function El(e) {
		return e.tag === 5 || e.tag === 3 || e.tag === 27;
	}
	function Dl(e) {
		return e && e.tag === 7 && e.stateNode !== null;
	}
	function Ol(e) {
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
			ff(e, e.return, t);
		}
	}
	function kl(e, t, n) {
		try {
			var r = e.stateNode;
			ip(r, e.type, n, t), r[vt] = t;
		} catch (t) {
			ff(e, e.return, t);
		}
	}
	function Al(e) {
		return e.tag === 5 || e.tag === 3 || e.tag === 26 || e.tag === 27 && Sp(e.type) || e.tag === 4;
	}
	function jl(e) {
		e: for (;;) {
			for (; e.sibling === null;) {
				if (e.return === null || Al(e.return)) return null;
				e = e.return;
			}
			for (e.sibling.return = e.return, e = e.sibling; e.tag !== 5 && e.tag !== 6 && e.tag !== 18;) {
				if (e.tag === 27 && Sp(e.type) || e.flags & 2 || e.child === null || e.tag === 4) continue e;
				e.child.return = e, e = e.child;
			}
			if (!(e.flags & 2)) return e.stateNode;
		}
	}
	function Ml(e, t, n, r) {
		var i = e.tag;
		if (i === 5 || i === 6) i = e.stateNode, t ? (n.nodeType === 9 ? n.body : n.nodeName === "HTML" ? n.ownerDocument.body : n).insertBefore(i, t) : (t = n.nodeType === 9 ? n.body : n.nodeName === "HTML" ? n.ownerDocument.body : n, t.appendChild(i), n = n._reactRootContainer, n != null || t.onclick !== null || (t.onclick = pn)), Cl(e, r), W = !0;
		else if (i !== 4 && (i === 27 && (Cl(e, r), r = null, Sp(e.type) && (n = e.stateNode, t = null)), e = e.child, e !== null)) for (Ml(e, t, n, r), e = e.sibling; e !== null;) Ml(e, t, n, r), e = e.sibling;
	}
	function Nl(e, t, n, r) {
		var i = e.tag;
		if (i === 5 || i === 6) i = e.stateNode, t ? n.insertBefore(i, t) : n.appendChild(i), Cl(e, r), W = !0;
		else if (i !== 4 && (i === 27 && (Cl(e, r), r = null, Sp(e.type) && (n = e.stateNode)), e = e.child, e !== null)) for (Nl(e, t, n, r), e = e.sibling; e !== null;) Nl(e, t, n, r), e = e.sibling;
	}
	function Pl(e) {
		var t = e.stateNode, n = e.memoizedProps;
		try {
			for (var r = e.type, i = t.attributes; i.length;) t.removeAttributeNode(i[0]);
			np(t, r, n), t[_t] = e, t[vt] = n;
		} catch (t) {
			ff(e, e.return, t);
		}
	}
	var Fl = !1, Il = null;
	function Ll(e) {
		(e.tag === 30 || e.subtreeFlags & 33554432) && (Fl = !0);
	}
	var Rl = null;
	function zl() {
		var e = Rl;
		return Rl = null, e;
	}
	var Bl = 0;
	function Vl(e, t, n, r, i) {
		return Bl = 0, Hl(e.child, t, n, r, i);
	}
	function Hl(e, t, n, r, i) {
		for (var a = !1; e !== null;) {
			if (e.tag === 5) {
				var o = e.stateNode;
				if (r !== null) {
					var s = Op(o);
					r.push(s), s.view && (a = !0);
				} else a || Op(o).view && (a = !0);
				Fl = !0, Tp(o, Bl === 0 ? t : t + "_" + Bl, n), Bl++;
			} else e.tag === 22 && e.memoizedState !== null || e.tag === 30 && i || Hl(e.child, t, n, r, i) && (a = !0);
			e = e.sibling;
		}
		return a;
	}
	function Ul(e, t) {
		for (; e !== null;) e.tag === 5 ? Ep(e.stateNode, e.memoizedProps) : e.tag === 22 && e.memoizedState !== null || e.tag === 30 && t || Ul(e.child, t), e = e.sibling;
	}
	function Wl(e) {
		if (e.subtreeFlags & 18874368) for (e = e.child; e !== null;) {
			if ((e.tag !== 22 || e.memoizedState === null) && (Wl(e), e.tag === 30 && e.flags & 18874368 && e.stateNode.paired)) {
				var t = e.memoizedProps;
				if (t.name == null || t.name === "auto") throw Error(i(544));
				var n = t.name;
				t = pi(t.default, t.share), t !== "none" && (Vl(e, n, t, null, !1) || Ul(e.child, !1));
			}
			e = e.sibling;
		}
	}
	function Gl(e, t) {
		if (e.tag === 30) {
			var n = e.stateNode, r = e.memoizedProps, i = di(r, n), a = pi(r.default, n.paired ? r.share : r.enter);
			a === "none" ? Wl(e) : Vl(e, i, a, null, !1) ? (Wl(e), n.paired || t || jd(e, r.onEnter)) : Ul(e.child, !1);
		} else if (e.subtreeFlags & 33554432) for (e = e.child; e !== null;) Gl(e, t), e = e.sibling;
		else Wl(e);
	}
	function Kl(e) {
		if (Il !== null && Il.size !== 0) {
			var t = Il;
			if (e.subtreeFlags & 18874368) for (e = e.child; e !== null;) {
				if (e.tag !== 22 || e.memoizedState === null) {
					if (e.tag === 30 && e.flags & 18874368) {
						var n = e.memoizedProps, r = n.name;
						if (r != null && r !== "auto") {
							var i = t.get(r);
							if (i !== void 0) {
								var a = pi(n.default, n.share);
								if (a !== "none" && (Vl(e, r, a, null, !1) ? (a = e.stateNode, i.paired = a, a.paired = i, jd(e, n.onShare)) : Ul(e.child, !1)), t.delete(r), t.size === 0) break;
							}
						}
					}
					Kl(e);
				}
				e = e.sibling;
			}
		}
	}
	function ql(e) {
		if (e.tag === 30) {
			var t = e.memoizedProps, n = di(t, e.stateNode), r = Il === null ? void 0 : Il.get(n), i = pi(t.default, r === void 0 ? t.exit : t.share);
			i !== "none" && (Vl(e, n, i, null, !1) ? r === void 0 ? jd(e, t.onExit) : (i = e.stateNode, r.paired = i, i.paired = r, Il.delete(n), jd(e, t.onShare)) : Ul(e.child, !1)), Il !== null && Kl(e);
		} else if (e.subtreeFlags & 33554432) for (e = e.child; e !== null;) ql(e), e = e.sibling;
		else Il !== null && Kl(e);
	}
	function Jl(e) {
		for (e = e.child; e !== null;) {
			if (e.tag === 30) {
				var t = e.memoizedProps, n = di(t, e.stateNode);
				t = pi(t.default, t.update), e.flags &= -5, t !== "none" && Vl(e, n, t, e.memoizedState = [], !1);
			} else e.subtreeFlags & 33554432 && Jl(e);
			e = e.sibling;
		}
	}
	function Yl(e) {
		if (e.subtreeFlags & 18874368) for (e = e.child; e !== null;) {
			if (e.tag !== 22 || e.memoizedState === null) {
				if (e.tag === 30 && e.flags & 18874368) {
					var t = e.stateNode;
					t.paired !== null && (t.paired = null, Ul(e.child, !1));
				}
				Yl(e);
			}
			e = e.sibling;
		}
	}
	function Xl(e) {
		if (e.tag === 30) e.stateNode.paired = null, Ul(e.child, !1), Yl(e);
		else if (e.subtreeFlags & 33554432) for (e = e.child; e !== null;) Xl(e), e = e.sibling;
		else Yl(e);
	}
	function Zl(e) {
		for (e = e.child; e !== null;) e.tag === 30 ? Ul(e.child, !1) : e.subtreeFlags & 33554432 && Zl(e), e = e.sibling;
	}
	function Ql(e, t, n, r, i, a, o) {
		for (var s = !1; t !== null;) {
			if (t.tag === 5) {
				var c = t.stateNode;
				if (a !== null && Bl < a.length) {
					var l = a[Bl], u = Op(c);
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
				e.flags & 4 && Tp(c, Bl === 0 ? n : n + "_" + Bl, i), s && e.flags & 4 || (Rl === null && (Rl = []), Rl.push(c, Bl === 0 ? r : r + "_" + Bl, t.memoizedProps)), Bl++;
			} else (t.tag !== 22 || t.memoizedState === null) && (t.tag === 30 && o ? e.flags |= t.flags & 32 : Ql(e, t.child, n, r, i, a, o) && (s = !0));
			t = t.sibling;
		}
		return s;
	}
	function $l(e, t) {
		for (e = e.child; e !== null;) {
			if (e.tag === 30) {
				var n = e.memoizedProps, r = e.stateNode, i = di(n, r), a = pi(n.default, n.update);
				if (t) {
					r = r.clones;
					var o = r === null ? null : r.map(kp);
				} else o = e.memoizedState, e.memoizedState = null;
				r = e;
				var s = e.child;
				Bl = 0, i = Ql(r, s, i, i, a, o, !1), e.flags & 4 && i && (t || jd(e, n.onUpdate));
			} else e.subtreeFlags & 33554432 && $l(e, t);
			e = e.sibling;
		}
	}
	var eu = !1, Y = !1, tu = !1, nu = !1, ru = typeof WeakSet == "function" ? WeakSet : Set, iu = null, au = !1, ou = !1, su = !1, cu = !1;
	function lu(e, t, n) {
		if (e = e.containerInfo, sp = gh, e = Vr(e), Hr(e)) {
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
		}, gh = !1, n = (n & 335544064) === n, iu = t, t = n ? 9270 : 1024; iu !== null;) {
			if (e = iu, n && (r = e.deletions, r !== null)) for (a = 0; a < r.length; a++) n && ql(r[a]);
			if (e.alternate === null && e.flags & 2) n && Ll(e), uu(n);
			else {
				if (e.tag === 22) {
					if (r = e.alternate, e.memoizedState !== null) {
						r !== null && r.memoizedState === null && n && ql(r), uu(n);
						continue;
					}
					if (r !== null && r.memoizedState !== null) {
						n && Ll(e), uu(n);
						continue;
					}
				}
				r = e.child, (e.subtreeFlags & t) !== 0 && r !== null ? (r.return = e, iu = r) : (n && Jl(e), uu(n));
			}
		}
		Il = null;
	}
	function uu(e) {
		for (; iu !== null;) {
			var t = iu, n = e, r = t.alternate, a = t.flags;
			switch (t.tag) {
				case 0:
				case 11:
				case 15: break;
				case 1:
					if (a & 1024 && r !== null) {
						n = void 0, a = r.memoizedProps, r = r.memoizedState;
						var o = t.stateNode;
						try {
							var s = _c(t.type, a);
							n = o.getSnapshotBeforeUpdate(s, r), o.__reactInternalSnapshotBeforeUpdate = n;
						} catch (e) {
							ff(t, t.return, e);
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
					n && r !== null && (n = di(r.memoizedProps, r.stateNode), a = t.memoizedProps, a = pi(a.default, a.update), a !== "none" && Vl(r, n, a, r.memoizedState = [], !0));
					break;
				default: if (a & 1024) throw Error(i(163));
			}
			if (r = t.sibling, r !== null) {
				r.return = t.return, iu = r;
				break;
			}
			iu = t.return;
		}
	}
	function du(e, t, n) {
		var r = n.flags;
		switch (n.tag) {
			case 0:
			case 11:
			case 15:
				ju(e, n), r & 4 && _l(5, n);
				break;
			case 1:
				if (ju(e, n), r & 4) {
					if (e = n.stateNode, t === null) try {
						e.componentDidMount();
					} catch (e) {
						ff(n, n.return, e);
					}
					else {
						var i = _c(n.type, t.memoizedProps);
						t = t.memoizedState;
						try {
							e.componentDidUpdate(i, t, e.__reactInternalSnapshotBeforeUpdate);
						} catch (e) {
							ff(n, n.return, e);
						}
					}
				}
				r & 64 && yl(n), r & 512 && xl(n, n.return);
				break;
			case 3:
				if (ju(e, n), r & 64 && (e = n.updateQueue, e !== null)) {
					if (t = null, n.child !== null) switch (n.child.tag) {
						case 27:
						case 5:
						case 1: t = n.child.stateNode;
					}
					try {
						yo(e, t);
					} catch (e) {
						ff(n, n.return, e);
					}
				}
				break;
			case 27: t === null && r & 4 && Pl(n);
			case 26:
			case 5:
				ju(e, n), t === null && r & 4 && Ol(n), r & 512 && xl(n, n.return);
				break;
			case 12:
				ju(e, n);
				break;
			case 31:
				ju(e, n), r & 4 && bu(e, n);
				break;
			case 13:
				ju(e, n), r & 4 && xu(e, n), r & 64 && (e = n.memoizedState, e !== null && (e = e.dehydrated, e !== null && (n = gf.bind(null, n), cm(e, n))));
				break;
			case 22:
				if (r = n.memoizedState !== null || eu, !r) {
					var a = t !== null && t.memoizedState !== null || Y;
					t = eu, i = Y, eu = r, (Y = a) && !i ? (r = 2, n.subtreeFlags & 8772 && (r |= 1), Nu(e, n, r)) : ju(e, n), eu = t, Y = i;
				}
				break;
			case 30:
				ju(e, n), r & 512 && xl(n, n.return);
				break;
			case 7: r & 512 && xl(n, n.return);
			default: ju(e, n);
		}
	}
	function fu(e, t) {
		for (e = e.child; e !== null;) pu(e, t), e = e.sibling;
	}
	function pu(e, t) {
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
					ff(e, e.return, t);
				}
				mu(e, t);
				break;
			case 6:
				try {
					e.stateNode.nodeValue = t ? "" : e.memoizedProps, W = !0;
				} catch (t) {
					ff(e, e.return, t);
				}
				break;
			case 18:
				try {
					var s = e.stateNode;
					t ? wp(s, !0) : wp(e.stateNode, !1);
				} catch (t) {
					ff(e, e.return, t);
				}
				break;
			case 22:
			case 23:
				e.memoizedState === null && fu(e, t);
				break;
			default: fu(e, t);
		}
	}
	function mu(e, t) {
		if (e.subtreeFlags & 67108864) for (e = e.child; e !== null;) {
			e: {
				var n = e, r = t;
				switch (n.tag) {
					case 4:
						pu(n, r);
						break e;
					case 22:
						n.memoizedState === null && mu(n, r);
						break e;
					default: mu(n, r);
				}
			}
			e = e.sibling;
		}
	}
	function hu(e) {
		var t = e.alternate;
		t !== null && (e.alternate = null, hu(t)), e.child = null, e.deletions = null, e.sibling = null, e.tag === 5 && (t = e.stateNode, t !== null && Et(t)), e.stateNode = null, e.return = null, e.dependencies = null, e.memoizedProps = null, e.memoizedState = null, e.pendingProps = null, e.stateNode = null, e.updateQueue = null;
	}
	var gu = null, _u = !1;
	function vu(e, t, n) {
		for (n = n.child; n !== null;) yu(e, t, n), n = n.sibling;
	}
	function yu(e, t, n) {
		if (qe && typeof qe.onCommitFiberUnmount == "function") try {
			qe.onCommitFiberUnmount(Ke, n);
		} catch {}
		switch (n.tag) {
			case 26:
				Y || Sl(n, t), vu(e, t, n), n.memoizedState ? n.memoizedState.count-- : n.stateNode && !Y && (n = n.stateNode, n.parentNode.removeChild(n));
				break;
			case 27:
				Y || Sl(n, t), Tl(n);
				var r = gu, i = _u;
				Sp(n.type) && (gu = n.stateNode, _u = !1), vu(e, t, n), gm(n.stateNode, n.type, n.memoizedProps), gu = r, _u = i;
				break;
			case 5: Y || Sl(n, t), Tl(n);
			case 6:
				if (n.tag === 6 && Tl(n), r = gu, i = _u, gu = null, vu(e, t, n), gu = r, _u = i, gu !== null) {
					if (_u) try {
						(gu.nodeType === 9 ? gu.body : gu.nodeName === "HTML" ? gu.ownerDocument.body : gu).removeChild(n.stateNode), W = !0;
					} catch (e) {
						ff(n, t, e);
					}
					else try {
						gu.removeChild(n.stateNode), W = !0;
					} catch (e) {
						ff(n, t, e);
					}
				}
				break;
			case 18:
				gu !== null && (_u ? (e = gu, Cp(e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, n.stateNode), Hh(e)) : Cp(gu, n.stateNode));
				break;
			case 4:
				r = gu, i = _u, gu = n.stateNode.containerInfo, _u = !0, vu(e, t, n), gu = r, _u = i;
				break;
			case 0:
			case 11:
			case 14:
			case 15:
				vl(2, n, t), Y || vl(4, n, t), vu(e, t, n);
				break;
			case 1:
				Y || (Sl(n, t), r = n.stateNode, typeof r.componentWillUnmount == "function" && bl(n, t, r)), vu(e, t, n);
				break;
			case 21:
				vu(e, t, n);
				break;
			case 22:
				Y = (r = Y) || n.memoizedState !== null, vu(e, t, n), Y = r;
				break;
			case 30:
				Sl(n, t), vu(e, t, n);
				break;
			case 7:
				Y || Sl(n, t), vu(e, t, n);
				break;
			default: vu(e, t, n);
		}
	}
	function bu(e, t) {
		if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null))) {
			e = e.dehydrated;
			try {
				Hh(e);
			} catch (e) {
				ff(t, t.return, e);
			}
		}
	}
	function xu(e, t) {
		if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null && (e = e.dehydrated, e !== null)))) try {
			Hh(e);
		} catch (e) {
			ff(t, t.return, e);
		}
	}
	function Su(e) {
		switch (e.tag) {
			case 31:
			case 13:
			case 19:
				var t = e.stateNode;
				return t === null && (t = e.stateNode = new ru()), t;
			case 22: return e = e.stateNode, t = e._retryCache, t === null && (t = e._retryCache = new ru()), t;
			default: throw Error(i(435, e.tag));
		}
	}
	function Cu(e, t) {
		var n = Su(e);
		t.forEach(function(t) {
			if (!n.has(t)) {
				n.add(t);
				var r = _f.bind(null, e, t);
				t.then(r, r);
			}
		});
	}
	function wu(e, t, n) {
		var r = t.deletions;
		if (r !== null) for (var a = 0; a < r.length; a++) {
			var o = r[a], s = e, c = t, l = c;
			e: for (; l !== null;) {
				switch (l.tag) {
					case 27:
						if (Sp(l.type)) {
							gu = l.stateNode, _u = !1;
							break e;
						}
						break;
					case 5:
						gu = l.stateNode, _u = !1;
						break e;
					case 3:
					case 4:
						gu = l.stateNode.containerInfo, _u = !0;
						break e;
				}
				l = l.return;
			}
			if (gu === null) throw Error(i(160));
			yu(s, c, o), gu = null, _u = !1, s = o.alternate, s !== null && (s.return = null), o.return = null;
		}
		if (t.subtreeFlags & 13886) for (t = t.child; t !== null;) Eu(t, e, n), t = t.sibling;
	}
	var Tu = null;
	function Eu(e, t, n) {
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
				wu(t, e, n), Du(e), a & 4 && (vl(3, e, e.return), _l(3, e), vl(5, e, e.return));
				break;
			case 1:
				wu(t, e, n), Du(e), a & 512 && (Y || r === null || Sl(r, r.return)), a & 64 && eu && (e = e.updateQueue, e !== null && (t = e.callbacks, t !== null && (n = e.shared.hiddenCallbacks, e.shared.hiddenCallbacks = n === null ? t : n.concat(t))));
				break;
			case 26:
				if (o = Tu, wu(t, e, n), Du(e), a & 512 && (Y || r === null || Sl(r, r.return)), a & 4) {
					if (a = r === null ? null : r.memoizedState, n = e.memoizedState, r === null) {
						if (n === null) {
							if (e.stateNode === null) {
								if (eu) e.stateNode = fp(e.type, e.memoizedProps, t.containerInfo, e);
								else {
									e: {
										t = e.type, n = e.memoizedProps, a = o.ownerDocument || o;
										t: switch (t) {
											case "title":
												r = a.getElementsByTagName("title")[0], (!r || r[wt] || r[_t] || r.namespaceURI === "http://www.w3.org/2000/svg" || r.hasAttribute("itemprop")) && (r = a.createElement(t), a.head.insertBefore(r, a.querySelector("head > title"))), np(r, t, n), r[_t] = e, jt(r), t = r;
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
										r[_t] = e, jt(r), t = r;
									}
									e.stateNode = t;
								}
							} else eu || Km(o, e.type, e.stateNode);
						} else e.stateNode = Bm(o, n, e.memoizedProps);
					} else a === n ? n === null && e.stateNode !== null && kl(e, e.memoizedProps, r.memoizedProps) : (a === null ? (t = r.stateNode, t === null || Y || t.parentNode.removeChild(t)) : a.count--, n === null ? eu || Km(o, e.type, e.stateNode) : Bm(o, n, e.memoizedProps));
				}
				break;
			case 27:
				wu(t, e, n), Du(e), a & 512 && (Y || r === null || Sl(r, r.return)), r !== null && a & 4 && kl(e, e.memoizedProps, r.memoizedProps);
				break;
			case 5:
				if (o = tu, tu = !1, wu(t, e, n), tu = o, Du(e), a & 512 && (Y || r === null || Sl(r, r.return)), e.flags & 32) {
					t = e.stateNode;
					try {
						an(t, ""), W = !0;
					} catch (t) {
						ff(e, e.return, t);
					}
				}
				a & 4 && e.stateNode != null && (t = e.memoizedProps, kl(e, t, r === null ? t : r.memoizedProps)), a & 1024 && (nu = !0);
				break;
			case 6:
				if (wu(t, e, n), Du(e), a & 4) {
					if (e.stateNode === null) throw Error(i(162));
					t = e.memoizedProps, n = e.stateNode;
					try {
						n.nodeValue = t, W = !0;
					} catch (t) {
						ff(e, e.return, t);
					}
				}
				break;
			case 3:
				if (W = !1, Wm = null, o = Tu, Tu = bm(t.containerInfo), wu(t, e, n), Tu = o, Du(e), a & 4 && r !== null && r.memoizedState.isDehydrated) try {
					Hh(t.containerInfo);
				} catch (t) {
					ff(e, e.return, t);
				}
				nu && (nu = !1, Ou(e)), W = !1;
				break;
			case 4:
				a = tu, tu = eu, r = Vt(), o = Tu, Tu = bm(e.stateNode.containerInfo), wu(t, e, n), Du(e), Tu = o, W && ou && (su = !0), W = r, tu = a;
				break;
			case 12:
				wu(t, e, n), Du(e);
				break;
			case 31:
				wu(t, e, n), Du(e), a & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Cu(e, t)));
				break;
			case 13:
				wu(t, e, n), Du(e), e.child.flags & 8192 && e.memoizedState !== null != (r !== null && r.memoizedState !== null) && (fd = Le()), a & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Cu(e, t)));
				break;
			case 22:
				o = e.memoizedState !== null, s = r !== null && r.memoizedState !== null;
				var c = eu, l = Y, u = tu;
				eu = c || o, tu = u || o, Y = l || s, wu(t, e, n), Y = l, tu = u, eu = c, Du(e), a & 8192 && (t = e.stateNode, t._visibility = o ? t._visibility & -2 : t._visibility | 1, !o || r === null || s || eu || Y || (t = s || Y, n = eu, r = Y, eu = o || eu, Y = t, Mu(e, 2), eu = n, Y = r), !o && tu || fu(e, o)), a & 4 && (t = e.updateQueue, t !== null && (n = t.retryQueue, n !== null && (t.retryQueue = null, Cu(e, n))));
				break;
			case 19:
				wu(t, e, n), Du(e), a & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Cu(e, t)));
				break;
			case 30:
				a & 512 && (Y || r === null || Sl(r, r.return)), a = Vt(), o = ou, s = (n & 335544064) === n, c = e.memoizedProps, ou = s && pi(c.default, c.update) !== "none", wu(t, e, n), Du(e), s && r !== null && W && (e.flags |= 4), ou = o, W = a;
				break;
			case 21: break;
			case 7: a & 512 && (Y || r === null || Sl(r, r.return)), r && r.stateNode !== null && (r.stateNode._fragmentFiber = e);
			default: wu(t, e, n), Du(e);
		}
	}
	function Du(e) {
		var t = e.flags;
		if (t & 2) {
			try {
				for (var n, r = e.return; r !== null;) {
					if (Al(r)) {
						n = r;
						break;
					}
					r = r.return;
				}
				r = null;
				for (var a = e.return; a !== null;) {
					if (Dl(a)) {
						var o = a.stateNode;
						r === null ? r = [o] : r.push(o);
					}
					if (El(a)) break;
					a = a.return;
				}
				var s = r;
				if (n == null) throw Error(i(160));
				switch (n.tag) {
					case 27:
						var c = n.stateNode;
						Nl(e, jl(e), c, s);
						break;
					case 5:
						var l = n.stateNode;
						n.flags & 32 && (an(l, ""), n.flags &= -33), Nl(e, jl(e), l, s);
						break;
					case 3:
					case 4:
						var u = n.stateNode.containerInfo;
						Ml(e, jl(e), u, s);
						break;
					default: throw Error(i(161));
				}
			} catch (t) {
				ff(e, e.return, t);
			}
			e.flags &= -3;
		}
		t & 4096 && (e.flags &= -4097);
	}
	function Ou(e) {
		if (e.subtreeFlags & 1024) for (e = e.child; e !== null;) {
			var t = e;
			Ou(t), t.tag === 5 && t.flags & 1024 && (t = t.stateNode, gh = !0, t.reset(), gh = !1), e = e.sibling;
		}
	}
	function ku(e, t) {
		if (t.subtreeFlags & 9270) for (t = t.child; t !== null;) Au(t, e), t = t.sibling;
		else $l(t, !1);
	}
	function Au(e, t) {
		var n = e.alternate;
		if (n === null) Gl(e, !1);
		else switch (e.tag) {
			case 3:
				if (cu = au = !1, zl(), ku(t, e), !au && !su) {
					if (e = Rl, e !== null) for (var r = 0; r < e.length; r += 3) {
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
					})), cu = !0;
				}
				Rl = null;
				break;
			case 5:
				ku(t, e);
				break;
			case 4:
				r = au, au = !1, ku(t, e), au && (su = !0), au = r;
				break;
			case 22:
				e.memoizedState === null && (n.memoizedState === null ? ku(t, e) : Gl(e, !1));
				break;
			case 30:
				r = au, i = zl(), au = !1, ku(t, e), au && (e.flags |= 4);
				var a = e.memoizedProps, o = e.stateNode;
				t = di(a, o), o = di(n.memoizedProps, o);
				var s = pi(a.default, a.update);
				s === "none" ? t = !1 : (a = n.memoizedState, n.memoizedState = null, n = e.child, Bl = 0, t = Ql(e, n, t, o, s, a, !0), Bl !== (a === null ? 0 : a.length) && (e.flags |= 32)), e.flags & 4 && t ? (jd(e, e.memoizedProps.onUpdate), Rl = i) : i !== null && (i.push.apply(i, Rl), Rl = i), au = e.flags & 32 ? !0 : r;
				break;
			default: ku(t, e);
		}
	}
	function ju(e, t) {
		if (t.subtreeFlags & 8772) for (t = t.child; t !== null;) du(e, t.alternate, t), t = t.sibling;
	}
	function Mu(e, t) {
		for (e = e.child; e !== null;) {
			var n = e, r = t;
			switch (n.tag) {
				case 0:
				case 11:
				case 14:
				case 15:
					vl(4, n, n.return), Mu(n, r);
					break;
				case 1:
					Sl(n, n.return);
					var i = n.stateNode;
					typeof i.componentWillUnmount == "function" && bl(n, n.return, i), Mu(n, r);
					break;
				case 27: r & 2 && gm(n.stateNode, n.type, n.memoizedProps);
				case 5:
					Sl(n, n.return), n.tag !== 5 && n.tag !== 27 || Tl(n), Mu(n, r);
					break;
				case 6:
					Tl(n);
					break;
				case 26:
					Sl(n, n.return), i = n.stateNode, n.memoizedState !== null || i === null || Y || i.parentNode.removeChild(i), Mu(n, r);
					break;
				case 22:
					n.memoizedState === null && Mu(n, r);
					break;
				case 30:
					Sl(n, n.return), Mu(n, r);
					break;
				case 7: Sl(n, n.return);
				default: Mu(n, r);
			}
			e = e.sibling;
		}
	}
	function Nu(e, t, n) {
		for (n = t.subtreeFlags & 8772 ? n : n & -2, t = t.child; t !== null;) {
			var r = t.alternate, i = e, a = t, o = a.flags, s = !!(n & 1);
			switch (a.tag) {
				case 0:
				case 11:
				case 15:
					Nu(i, a, n), _l(4, a);
					break;
				case 1:
					if (Nu(i, a, n), r = a, i = r.stateNode, typeof i.componentDidMount == "function") try {
						i.componentDidMount();
					} catch (e) {
						ff(r, r.return, e);
					}
					if (r = a, i = r.updateQueue, i !== null) {
						var c = r.stateNode;
						try {
							var l = i.shared.hiddenCallbacks;
							if (l !== null) for (i.shared.hiddenCallbacks = null, i = 0; i < l.length; i++) vo(l[i], c);
						} catch (e) {
							ff(r, r.return, e);
						}
					}
					s && o & 64 && yl(a), xl(a, a.return);
					break;
				case 27: n & 2 && Pl(a);
				case 5:
					a.tag !== 5 && a.tag !== 27 || wl(a), Nu(i, a, n), s && r === null && o & 4 && Ol(a), xl(a, a.return);
					break;
				case 6:
					wl(a);
					break;
				case 26:
					c = a.stateNode, a.memoizedState !== null || c === null || eu || Km(bm(c.ownerDocument), a.type, c), Nu(i, a, n), s && r === null && o & 4 && Ol(a), xl(a, a.return);
					break;
				case 12:
					Nu(i, a, n);
					break;
				case 31:
					Nu(i, a, n), s && o & 4 && bu(i, a);
					break;
				case 13:
					Nu(i, a, n), s && o & 4 && xu(i, a);
					break;
				case 22:
					a.memoizedState === null && Nu(i, a, n), xl(a, a.return);
					break;
				case 30:
					Nu(i, a, n), xl(a, a.return);
					break;
				case 7: xl(a, a.return);
				default: Nu(i, a, n);
			}
			t = t.sibling;
		}
	}
	function Pu(e, t) {
		var n = null;
		e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (n = e.memoizedState.cachePool.pool), e = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (e = t.memoizedState.cachePool.pool), e !== n && (e != null && e.refCount++, n != null && Da(n));
	}
	function Fu(e, t) {
		e = null, t.alternate !== null && (e = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== e && (t.refCount++, e != null && Da(e));
	}
	function Iu(e, t, n, r) {
		var i = (n & 335544064) === n;
		if (t.subtreeFlags & (i ? 10262 : 10256)) for (t = t.child; t !== null;) Lu(e, t, n, r), t = t.sibling;
		else i && Zl(t);
	}
	function Lu(e, t, n, r) {
		var i = (n & 335544064) === n;
		i && t.alternate === null && t.return !== null && t.return.alternate !== null && Xl(t);
		var a = t.flags;
		switch (t.tag) {
			case 0:
			case 11:
			case 15:
				Iu(e, t, n, r), a & 2048 && _l(9, t);
				break;
			case 1:
				Iu(e, t, n, r);
				break;
			case 3:
				Iu(e, t, n, r), i && cu && (e = e.containerInfo, e = e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, e.style.viewTransitionName === "root" && (e.style.viewTransitionName = ""), e = e.ownerDocument.documentElement, e !== null && e.style.viewTransitionName === "none" && (e.style.viewTransitionName = "")), a & 2048 && (a = null, t.alternate !== null && (a = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== a && (t.refCount++, a != null && Da(a)));
				break;
			case 12:
				if (a & 2048) {
					Iu(e, t, n, r), a = t.stateNode;
					try {
						var o = t.memoizedProps, s = o.id, c = o.onPostCommit;
						typeof c == "function" && c(s, t.alternate === null ? "mount" : "update", a.passiveEffectDuration, -0);
					} catch (e) {
						ff(t, t.return, e);
					}
				} else Iu(e, t, n, r);
				break;
			case 31:
			case 13:
				Iu(e, t, n, r);
				break;
			case 23: break;
			case 22:
				o = t.stateNode, s = t.alternate, t.memoizedState === null ? (i && s !== null && s.memoizedState !== null && Xl(t), o._visibility & 2 ? Iu(e, t, n, r) : (o._visibility |= 2, Ru(e, t, n, r, !!(t.subtreeFlags & 10256) || !1))) : (i && s !== null && s.memoizedState === null && Xl(s), o._visibility & 2 ? Iu(e, t, n, r) : zu(e, t)), a & 2048 && Pu(s, t);
				break;
			case 24:
				Iu(e, t, n, r), a & 2048 && Fu(t.alternate, t);
				break;
			case 30:
				i && (a = t.alternate, a !== null && (Ul(a.child, !0), Ul(t.child, !0))), Iu(e, t, n, r);
				break;
			default: Iu(e, t, n, r);
		}
	}
	function Ru(e, t, n, r, i) {
		for (i &&= !!(t.subtreeFlags & 10256) || !1, t = t.child; t !== null;) {
			var a = e, o = t, s = n, c = r, l = o.flags;
			switch (o.tag) {
				case 0:
				case 11:
				case 15:
					Ru(a, o, s, c, i), _l(8, o);
					break;
				case 23: break;
				case 22:
					var u = o.stateNode;
					o.memoizedState === null ? (u._visibility |= 2, Ru(a, o, s, c, i)) : u._visibility & 2 ? Ru(a, o, s, c, i) : zu(a, o), i && l & 2048 && Pu(o.alternate, o);
					break;
				case 24:
					Ru(a, o, s, c, i), i && l & 2048 && Fu(o.alternate, o);
					break;
				default: Ru(a, o, s, c, i);
			}
			t = t.sibling;
		}
	}
	function zu(e, t) {
		if (t.subtreeFlags & 10256) for (t = t.child; t !== null;) {
			var n = e, r = t, i = r.flags;
			switch (r.tag) {
				case 22:
					zu(n, r), i & 2048 && Pu(r.alternate, r);
					break;
				case 24:
					zu(n, r), i & 2048 && Fu(r.alternate, r);
					break;
				default: zu(n, r);
			}
			t = t.sibling;
		}
	}
	var Bu = 8192;
	function Vu(e, t, n) {
		if (e.subtreeFlags & Bu) for (e = e.child; e !== null;) Hu(e, t, n), e = e.sibling;
	}
	function Hu(e, t, n) {
		switch (e.tag) {
			case 26:
				Vu(e, t, n), e.flags & Bu && (e.memoizedState === null ? (e = e.stateNode, (t & 335544128) === t && Zm(n, e)) : Qm(n, Tu, e.memoizedState, e.memoizedProps));
				break;
			case 5:
				Vu(e, t, n), e.flags & Bu && (e = e.stateNode, (t & 335544128) === t && Zm(n, e));
				break;
			case 3:
			case 4:
				var r = Tu;
				Tu = bm(e.stateNode.containerInfo), Vu(e, t, n), Tu = r;
				break;
			case 22:
				e.memoizedState === null && (r = e.alternate, r !== null && r.memoizedState !== null ? (r = Bu, Bu = 16777216, Vu(e, t, n), Bu = r) : Vu(e, t, n));
				break;
			case 30:
				if ((e.flags & Bu) !== 0 && (r = e.memoizedProps.name, r != null && r !== "auto")) {
					var i = e.stateNode;
					i.paired = null, Il === null && (Il = /* @__PURE__ */ new Map()), Il.set(r, i);
				}
				Vu(e, t, n);
				break;
			default: Vu(e, t, n);
		}
	}
	function Uu(e) {
		var t = e.alternate;
		if (t !== null && (e = t.child, e !== null)) {
			t.child = null;
			do
				t = e.sibling, e.sibling = null, e = t;
			while (e !== null);
		}
	}
	function Wu(e) {
		var t = e.deletions;
		if (e.flags & 16) {
			if (t !== null) for (var n = 0; n < t.length; n++) {
				var r = t[n];
				iu = r, qu(r, e);
			}
			Uu(e);
		}
		if (e.subtreeFlags & 10256) for (e = e.child; e !== null;) Gu(e), e = e.sibling;
	}
	function Gu(e) {
		switch (e.tag) {
			case 0:
			case 11:
			case 15:
				Wu(e), e.flags & 2048 && vl(9, e, e.return);
				break;
			case 3:
			case 12:
				Wu(e);
				break;
			case 22:
				var t = e.stateNode;
				e.memoizedState !== null && t._visibility & 2 && (e.return === null || e.return.tag !== 13) ? (t._visibility &= -3, Ku(e)) : Wu(e);
				break;
			default: Wu(e);
		}
	}
	function Ku(e) {
		var t = e.deletions;
		if (e.flags & 16) {
			if (t !== null) for (var n = 0; n < t.length; n++) {
				var r = t[n];
				iu = r, qu(r, e);
			}
			Uu(e);
		}
		for (e = e.child; e !== null;) {
			switch (t = e, t.tag) {
				case 0:
				case 11:
				case 15:
					vl(8, t, t.return), Ku(t);
					break;
				case 22:
					n = t.stateNode, n._visibility & 2 && (n._visibility &= -3, Ku(t));
					break;
				default: Ku(t);
			}
			e = e.sibling;
		}
	}
	function qu(e, t) {
		for (; iu !== null;) {
			var n = iu;
			switch (n.tag) {
				case 0:
				case 11:
				case 15:
					vl(8, n, t);
					break;
				case 23:
				case 22:
					if (n.memoizedState !== null && n.memoizedState.cachePool !== null) {
						var r = n.memoizedState.cachePool.pool;
						r != null && r.refCount++;
					}
					break;
				case 24: Da(n.memoizedState.cache);
			}
			if (r = n.child, r !== null) r.return = n, iu = r;
			else for (n = e; iu !== null;) {
				r = iu;
				var i = r.sibling, a = r.return;
				if (hu(r), r === n) {
					iu = null;
					break;
				}
				if (i !== null) {
					i.return = a, iu = i;
					break;
				}
				iu = a;
			}
		}
	}
	var Ju = {
		getCacheForType: function(e) {
			var t = ya(Ta), n = t.data.get(e);
			return n === void 0 && (n = e(), t.data.set(e, n)), n;
		},
		cacheSignal: function() {
			return ya(Ta).controller.signal;
		}
	}, Yu = typeof WeakMap == "function" ? WeakMap : Map, X = 0, Xu = null, Z = null, Q = 0, Zu = 0, Qu = null, $u = !1, ed = !1, td = !1, nd = 0, rd = 0, id = 0, ad = 0, od = 0, sd = 0, cd = 0, ld = null, ud = null, dd = !1, fd = 0, pd = 0, md = 1e400, hd = null, gd = null, _d = 0, vd = null, yd = null, bd = 0, xd = 0, Sd = null, Cd = null, wd = null, Td = null, Ed = null, Dd = 0, Od = null;
	function kd() {
		return X & 2 && Q !== 0 ? Q & -Q : R.T === null ? mt() : Nf();
	}
	function Ad() {
		if (sd === 0) {
			if (!(Q & 536870912) || K) {
				var e = $e;
				$e <<= 1, !($e & 3932160) && ($e = 262144), sd = e;
			} else sd = 536870912;
		}
		return e = To.current, e !== null && (e.flags |= 32), sd;
	}
	function jd(e, t) {
		if (t != null) {
			var n = e.stateNode, r = n.ref;
			r === null && (r = n.ref = Pp(di(e.memoizedProps, n))), Td === null && (Td = []), Td.push(t.bind(null, r));
		}
	}
	function Md(e, t, n) {
		(e === Xu && (Zu === 2 || Zu === 9) || e.cancelPendingCommit !== null) && (zd(e, 0), Id(e, Q, sd, !1)), ct(e, n), X & 2 && e === Xu || (e === Xu && (!(X & 2) && (ad |= n), rd === 4 && Id(e, Q, sd, !1)), Tf(e));
	}
	function Nd(e, t, n) {
		if (X & 6) throw Error(i(327));
		var r = !n && !(t & 127) && (t & e.expiredLanes) === 0 || rt(e, t), a = r ? qd(e, t) : Gd(e, t, !0), o = r;
		do {
			if (a === 0) {
				ed && !r && Id(e, t, 0, !1);
				break;
			}
			if (n = e.current.alternate, o && !Fd(n)) a = Gd(e, t, !1), o = !1;
			else {
				if (a === 2) {
					if (o = t, e.errorRecoveryDisabledLanes & o) var s = 0;
					else s = e.pendingLanes & -536870913, s = s === 0 ? s & 536870912 ? 536870912 : 0 : s;
					if (s !== 0) {
						t = s;
						e: {
							var c = e;
							a = ld;
							var l = c.current.memoizedState.isDehydrated;
							if (l && (zd(c, s).flags |= 256), s = Gd(c, s, !1), s !== 2 && s !== 6) {
								if (td && !l) {
									c.errorRecoveryDisabledLanes |= o, ad |= o, a = 4;
									break e;
								}
								o = ud, ud = a, o !== null && (ud === null ? ud = o : ud.push.apply(ud, o));
							}
							a = s;
						}
						if (o = !1, a !== 2) continue;
					}
				}
				if (a === 1) {
					zd(e, 0), Id(e, t, 0, !0);
					break;
				}
				e: {
					switch (r = e, o = a, o) {
						case 0:
						case 1: throw Error(i(345));
						case 4: if ((t & 4194048) !== t && (t & 62914560) !== t) break;
						case 6:
							Id(r, t, sd, !$u);
							break e;
						case 2:
							ud = null;
							break;
						case 3:
						case 5: break;
						default: throw Error(i(329));
					}
					if ((t & 62914560) === t && (a = fd + 300 - Le(), 10 < a)) {
						if (Id(r, t, sd, !$u), nt(r, 0, !0) !== 0) break e;
						bd = t, r.timeoutHandle = gp(Pd.bind(null, r, n, ud, hd, dd, t, sd, ad, cd, $u, o, "Throttled", -0, 0), a);
						break e;
					}
					Pd(r, n, ud, hd, dd, t, sd, ad, cd, $u, o, null, -0, 0);
				}
				break;
			}
		} while (1);
		Tf(e);
	}
	function Pd(e, t, n, r, i, a, o, s, c, l, u, d, f, p) {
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
			unsuspend: pn
		}, Il = null, Hu(t, a, d), h && (m = d, h = e.containerInfo, h = (h.nodeType === 9 ? h : h.ownerDocument).__reactViewTransition, h != null && (m.count++, m.waitingForViewTransition = !0, m = nh.bind(m), h.finished.then(m, m))), m = (a & 62914560) === a ? fd - Le() : (a & 4194048) === a ? pd - Le() : 0, m = eh(d, m), m !== null) ? (bd = a, e.cancelPendingCommit = m(ef.bind(null, e, t, a, n, r, i, o, s, c, l, u, d, null, f, p)), Id(e, a, o, !l)) : ef(e, t, a, n, r, i, o, s, c, l, u, d);
	}
	function Fd(e) {
		for (var t = e;;) {
			var n = t.tag;
			if ((n === 0 || n === 11 || n === 15) && t.flags & 16384 && (n = t.updateQueue, n !== null && (n = n.stores, n !== null))) for (var r = 0; r < n.length; r++) {
				var i = n[r], a = i.getSnapshot;
				i = i.value;
				try {
					if (!Fr(a(), i)) return !1;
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
	function Id(e, t, n, r) {
		t = it(e, t), t &= ~od, t &= ~ad, e.suspendedLanes |= t, e.pingedLanes &= ~t, r && (e.warmLanes |= t), r = e.expirationTimes;
		for (var i = t; 0 < i;) {
			var a = 31 - Ye(i), o = 1 << a;
			r[a] = -1, i &= ~o;
		}
		n !== 0 && ut(e, n, t);
	}
	function Ld() {
		return X & 6 ? !0 : (Ef(0, !1), !1);
	}
	function Rd() {
		if (Z !== null) {
			if (Zu === 0) var e = Z.return;
			else e = Z, da = ua = null, $o(e), $a = null, eo = 0, e = Z;
			for (; e !== null;) gl(e.alternate, e), e = e.return;
			Z = null;
		}
	}
	function zd(e, t) {
		var n = e.timeoutHandle;
		return n !== -1 && (e.timeoutHandle = -1, _p(n)), n = e.cancelPendingCommit, n !== null && (e.cancelPendingCommit = null, n()), bd = 0, Rd(), Xu = e, Z = n = Oi(e.current, null), Q = t, Zu = 0, Qu = null, $u = !1, ed = rt(e, t), td = !1, cd = sd = od = ad = id = rd = 0, ud = ld = null, dd = !1, nd = it(e, t), vi(), n;
	}
	function Bd(e, t) {
		q = null, R.H = lc, t === Ua || t === Ga ? (t = Za(), Zu = 3) : t === Wa ? (t = Za(), Zu = 4) : Zu = t === Dc ? 8 : typeof t == "object" && t && typeof t.then == "function" ? 6 : 1, Qu = t, Z === null && (rd = 1, xc(e, Ii(t, e.current)));
	}
	function Vd() {
		var e = To.current;
		return e === null ? !0 : (Q & 4194048) === Q ? Eo === null : (Q & 62914560) === Q || Q & 536870912 ? e === Eo : !1;
	}
	function Hd() {
		var e = R.H;
		return R.H = lc, e === null ? lc : e;
	}
	function Ud() {
		var e = R.A;
		return R.A = Ju, e;
	}
	function Wd() {
		rd = 4, $u || (Q & 4194048) !== Q && To.current !== null || (ed = !0), !(id & 0x7ffffff) && !(ad & 0x7ffffff) || Xu === null || Id(Xu, Q, sd, !1);
	}
	function Gd(e, t, n) {
		var r = X;
		X |= 2;
		var i = Hd(), a = Ud();
		(Xu !== e || Q !== t) && (hd = null, zd(e, t)), t = !1;
		var o = rd;
		e: do
			try {
				if (Zu !== 0 && Z !== null) {
					var s = Z, c = Qu;
					switch (Zu) {
						case 8:
							Rd(), o = 6;
							break e;
						case 3:
						case 2:
						case 9:
						case 6:
							To.current === null && (t = !0);
							var l = Zu;
							if (Zu = 0, Qu = null, Zd(e, s, c, l), n && ed) {
								o = 0;
								break e;
							}
							break;
						default: l = Zu, Zu = 0, Qu = null, Zd(e, s, c, l);
					}
				}
				Kd(), o = rd;
				break;
			} catch (t) {
				Bd(e, t);
			}
		while (1);
		return t && e.shellSuspendCounter++, da = ua = null, X = r, R.H = i, R.A = a, Z === null && (Xu = null, Q = 0, vi()), o;
	}
	function Kd() {
		for (; Z !== null;) Yd(Z);
	}
	function qd(e, t) {
		var n = X;
		X |= 2;
		var r = Hd(), a = Ud();
		Xu !== e || Q !== t ? (hd = null, md = Le() + 500, zd(e, t)) : ed = rt(e, t);
		e: do
			try {
				if (Zu !== 0 && Z !== null) {
					t = Z;
					var o = Qu;
					t: switch (Zu) {
						case 1:
							Zu = 0, Qu = null, Zd(e, t, o, 1);
							break;
						case 2:
						case 9:
							if (qa(o)) {
								Zu = 0, Qu = null, Xd(t);
								break;
							}
							t = function() {
								Zu !== 2 && Zu !== 9 || Xu !== e || (Zu = 7), Tf(e);
							}, o.then(t, t);
							break e;
						case 3:
							Zu = 7;
							break e;
						case 4:
							Zu = 5;
							break e;
						case 7:
							qa(o) ? (Zu = 0, Qu = null, Xd(t)) : (Zu = 0, Qu = null, Zd(e, t, o, 7));
							break;
						case 5:
							var s = null;
							switch (Z.tag) {
								case 26: s = Z.memoizedState;
								case 5:
								case 27:
									var c = Z;
									if (s ? Ym(s) : c.stateNode.complete) {
										Zu = 0, Qu = null;
										var l = c.sibling;
										if (l !== null) Z = l;
										else {
											var u = c.return;
											u === null ? Z = null : (Z = u, Qd(u));
										}
										break t;
									}
							}
							Zu = 0, Qu = null, Zd(e, t, o, 5);
							break;
						case 6:
							Zu = 0, Qu = null, Zd(e, t, o, 6);
							break;
						case 8:
							Rd(), rd = 6;
							break e;
						default: throw Error(i(462));
					}
				}
				Jd();
				break;
			} catch (t) {
				Bd(e, t);
			}
		while (1);
		return da = ua = null, R.H = r, R.A = a, X = n, Z === null ? (Xu = null, Q = 0, vi(), rd) : 0;
	}
	function Jd() {
		for (; Z !== null && !Fe();) Yd(Z);
	}
	function Yd(e) {
		var t = sl(e.alternate, e, nd);
		e.memoizedProps = e.pendingProps, t === null ? Qd(e) : Z = t;
	}
	function Xd(e) {
		var t = e, n = t.alternate;
		switch (t.tag) {
			case 15:
			case 0:
				t = Vc(n, t, t.pendingProps, t.type, void 0, Q);
				break;
			case 11:
				t = Vc(n, t, t.pendingProps, t.type.render, t.ref, Q);
				break;
			case 5:
				$o(t);
				var r = t;
				r === Zi && (K ? (ia(r), r.tag === 5 && r.stateNode != null && (Qi = r.stateNode)) : (ia(r), K = !0));
			default: gl(n, t), t = Z = ki(t, nd), t = sl(n, t, nd);
		}
		e.memoizedProps = e.pendingProps, t === null ? Qd(e) : Z = t;
	}
	function Zd(e, t, n, r) {
		da = ua = null, $o(t), $a = null, eo = 0;
		var i = t.return;
		try {
			if (Ec(e, i, t, n, Q)) {
				rd = 1, xc(e, Ii(n, e.current)), Z = null;
				return;
			}
		} catch (t) {
			if (i !== null) throw Z = i, t;
			rd = 1, xc(e, Ii(n, e.current)), Z = null;
			return;
		}
		t.flags & 32768 ? (K || r === 1 ? e = !0 : ed || Q & 536870912 ? e = !1 : ($u = e = !0, (r === 2 || r === 9 || r === 3 || r === 6) && (r = To.current, r !== null && r.tag === 13 && (r.flags |= 16384))), $d(t, e)) : Qd(t);
	}
	function Qd(e) {
		var t = e;
		do {
			if (t.flags & 32768) {
				$d(t, $u);
				return;
			}
			e = t.return;
			var n = ml(t.alternate, t, nd);
			if (n !== null) {
				Z = n;
				return;
			}
			if (t = t.sibling, t !== null) {
				Z = t;
				return;
			}
			Z = t = e;
		} while (t !== null);
		rd === 0 && (rd = 5);
	}
	function $d(e, t) {
		do {
			var n = hl(e.alternate, e);
			if (n !== null) {
				n.flags &= 32767, Z = n;
				return;
			}
			if (n = e.return, n !== null && (n.flags |= 32768, n.subtreeFlags = 0, n.deletions = null), !t && (e = e.sibling, e !== null)) {
				Z = e;
				return;
			}
			Z = e = n;
		} while (e !== null);
		rd = 6, Z = null;
	}
	function ef(e, t, n, r, a, o, s, c, l, u, d, f) {
		e.cancelPendingCommit = null;
		do
			lf();
		while (_d !== 0);
		if (X & 6) throw Error(i(327));
		if (t !== null) {
			if (t === e.current) throw Error(i(177));
			e === Xu && (Z = Xu = null, Q = 0), yd = t, vd = e, bd = n, Sd = a, Cd = r, tf(e, t, n, s, c, l, f);
		}
	}
	function tf(e, t, n, r, i, a, o) {
		var s = t.lanes | t.childLanes;
		if (xd = s, s |= _i, lt(e, n, s, r, i, a), Td = null, (n & 335544064) === n ? (Ed = Aa(e), r = 10262) : (Ed = null, r = 10256), (t.subtreeFlags & r) !== 0 || (t.flags & r) !== 0 ? (e.callbackNode = null, e.callbackPriority = 0, vf(Ve, function() {
			return uf(), null;
		})) : (e.callbackNode = null, e.callbackPriority = 0), Fl = !1, r = !!(t.flags & 13878), t.subtreeFlags & 13878 || r) {
			r = R.T, R.T = null, i = z.p, z.p = 2, a = X, X |= 4;
			try {
				lu(e, t, n);
			} finally {
				X = a, z.p = i, R.T = r;
			}
		}
		_d = 1, Fl ? wd = Mp(o, e.containerInfo, Ed, af, of, rf, sf, uf, nf, null, null) : (af(), of(), sf());
	}
	function nf(e) {
		_d !== 0 && (0, vd.onRecoverableError)(e, { componentStack: null });
	}
	function rf() {
		_d === 3 && (_d = 0, Au(yd, vd), _d = 4);
	}
	function af() {
		if (_d === 1) {
			_d = 0;
			var e = vd, t = yd, n = bd, r = !!(t.flags & 13878);
			if (t.subtreeFlags & 13878 || r) {
				r = R.T, R.T = null;
				var i = z.p;
				z.p = 2;
				var a = X;
				X |= 4;
				try {
					ou = su = !1, Eu(t, e, n), n = cp;
					var o = Vr(e.containerInfo), s = n.focusedElem, c = n.selectionRange;
					if (o !== s && s && s.ownerDocument && Br(s.ownerDocument.documentElement, s)) {
						if (c !== null && Hr(s)) {
							var l = c.start, u = c.end;
							if (u === void 0 && (u = l), "selectionStart" in s) s.selectionStart = l, s.selectionEnd = Math.min(u, s.value.length);
							else {
								var d = s.ownerDocument || document, f = d && d.defaultView || window;
								if (f.getSelection) {
									var p = f.getSelection(), m = s.textContent.length, h = Math.min(c.start, m), g = c.end === void 0 ? h : Math.min(c.end, m);
									!p.extend && h > g && (o = g, g = h, h = o);
									var _ = zr(s, h), v = zr(s, g);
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
					X = a, z.p = i, R.T = r;
				}
			}
			e.current = t, _d = 2;
		}
	}
	function of() {
		if (_d === 2) {
			_d = 0;
			var e = vd, t = yd, n = !!(t.flags & 8772);
			if (t.subtreeFlags & 8772 || n) {
				n = R.T, R.T = null;
				var r = z.p;
				z.p = 2;
				var i = X;
				X |= 4;
				try {
					du(e, t.alternate, t);
				} finally {
					X = i, z.p = r, R.T = n;
				}
			}
			_d = 3;
		}
	}
	function sf() {
		if (_d === 4 || _d === 3) {
			_d = 0;
			var e = wd;
			wd = null, Ie();
			var t = vd, n = yd, r = bd, i = Cd, a = (r & 335544064) === r ? 10262 : 10256;
			if ((n.subtreeFlags & a) !== 0 || (n.flags & a) !== 0 ? _d = 5 : (_d = 0, yd = vd = null, cf(t, t.pendingLanes)), a = t.pendingLanes, a === 0 && (gd = null), pt(r), n = n.stateNode, qe && typeof qe.onCommitFiberRoot == "function") try {
				qe.onCommitFiberRoot(Ke, n, void 0, (n.current.flags & 128) == 128);
			} catch {}
			if (i !== null) {
				n = R.T, a = z.p, z.p = 2, R.T = null;
				try {
					for (var o = t.onRecoverableError, s = 0; s < i.length; s++) {
						var c = i[s];
						o(c.value, { componentStack: c.stack });
					}
				} finally {
					R.T = n, z.p = a;
				}
			}
			if (i = Td, o = Ed, Ed = null, i !== null && (Td = null, o === null && (o = []), e !== null)) for (c = 0; c < i.length; c++) n = (0, i[c])(o), n !== void 0 && e.finished.finally(n);
			bd & 3 && lf(), Tf(t), a = t.pendingLanes, r & 261930 && a & 42 ? t === Od ? Dd++ : (Dd = 0, Od = t) : (Dd = 0, Od = null), Ef(0, !1);
		}
	}
	function cf(e, t) {
		(e.pooledCacheLanes &= t) === 0 && (t = e.pooledCache, t != null && (e.pooledCache = null, Da(t)));
	}
	function lf() {
		return wd !== null && (wd.skipTransition(), wd = null), af(), of(), sf(), uf();
	}
	function uf() {
		if (_d !== 5) return !1;
		var e = vd, t = xd;
		xd = 0;
		var n = pt(bd), r = R.T, a = z.p;
		try {
			z.p = 32 > n ? 32 : n, R.T = null, n = Sd, Sd = null;
			var o = vd, s = bd;
			if (_d = 0, yd = vd = null, bd = 0, X & 6) throw Error(i(331));
			var c = X;
			if (X |= 4, Gu(o.current), Lu(o, o.current, s, n), X = c, Ef(0, !1), qe && typeof qe.onPostCommitFiberRoot == "function") try {
				qe.onPostCommitFiberRoot(Ke, o);
			} catch {}
			return !0;
		} finally {
			z.p = a, R.T = r, cf(e, t);
		}
	}
	function df(e, t, n) {
		t = Ii(n, t), t = Cc(e.stateNode, t, 2), e = fo(e, t, 2), e !== null && (ct(e, 2), Tf(e));
	}
	function ff(e, t, n) {
		if (e.tag === 3) df(e, e, n);
		else for (; t !== null;) {
			if (t.tag === 3) {
				df(t, e, n);
				break;
			}
			if (t.tag === 1) {
				var r = t.stateNode;
				if (typeof t.type.getDerivedStateFromError == "function" || typeof r.componentDidCatch == "function" && (gd === null || !gd.has(r))) {
					e = Ii(n, e), n = wc(2), r = fo(t, n, 2), r !== null && (Tc(n, r, t, e), ct(r, 2), Tf(r));
					break;
				}
			}
			t = t.return;
		}
	}
	function pf(e, t, n) {
		var r = e.pingCache;
		if (r === null) {
			r = e.pingCache = new Yu();
			var i = /* @__PURE__ */ new Set();
			r.set(t, i);
		} else i = r.get(t), i === void 0 && (i = /* @__PURE__ */ new Set(), r.set(t, i));
		i.has(n) || (td = !0, i.add(n), e = mf.bind(null, e, t, n), t.then(e, e));
	}
	function mf(e, t, n) {
		var r = e.pingCache;
		r !== null && r.delete(t), e.pingedLanes |= e.suspendedLanes & n, e.warmLanes &= ~n, Xu === e && (Q & n) === n && (rd === 4 || rd === 3 && (Q & 62914560) === Q && 300 > Le() - fd ? X & 2 ? od |= n : zd(e, 0) : od |= n, cd === Q && (cd = 0)), Tf(e);
	}
	function hf(e, t) {
		t === 0 && (t = ot()), e = xi(e, t), e !== null && (ct(e, t), Tf(e));
	}
	function gf(e) {
		var t = e.memoizedState, n = 0;
		t !== null && (n = t.retryLane), hf(e, n);
	}
	function _f(e, t) {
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
		r !== null && r.delete(t), hf(e, n);
	}
	function vf(e, t) {
		return Ne(e, t);
	}
	var yf = null, bf = null, xf = !1, Sf = !1, Cf = !1, wf = 0;
	function Tf(e) {
		e !== bf && e.next === null && (bf === null ? yf = bf = e : bf = bf.next = e), Sf = !0, xf || (xf = !0, Mf());
	}
	function Ef(e, t) {
		if (!Cf && Sf) {
			Cf = !0;
			do
				for (var n = !1, r = yf; r !== null;) {
					if (!t) {
						if (e !== 0) {
							var i = r.pendingLanes;
							if (i === 0) var a = 0;
							else {
								var o = r.suspendedLanes, s = r.pingedLanes;
								a = (1 << 31 - Ye(42 | e) + 1) - 1, a &= i & ~(o & ~s), a = a & 0xc000095 ? a & 0xc000095 | 1 : a ? a | 2 : 0;
							}
							a !== 0 && (n = !0, jf(r, a));
						} else a = Q, a = nt(r, r === Xu ? a : 0, r.cancelPendingCommit !== null || r.timeoutHandle !== -1), !(a & 3) || rt(r, a) || (n = !0, jf(r, a));
					}
					r = r.next;
				}
			while (n);
			Cf = !1;
		}
	}
	function Df() {
		Of();
	}
	function Of() {
		Sf = xf = !1;
		var e = 0;
		wf !== 0 && hp() && (e = wf);
		for (var t = Le(), n = null, r = yf; r !== null;) {
			var i = r.next, a = kf(r, t);
			a === 0 ? (r.next = null, n === null ? yf = i : n.next = i, i === null && (bf = n)) : (n = r, (e !== 0 || a & 3) && (Sf = !0)), r = i;
		}
		_d !== 0 && _d !== 5 || Ef(e, !1), wf !== 0 && (wf = 0);
	}
	function kf(e, t) {
		for (var n = e.suspendedLanes, r = e.pingedLanes, i = e.expirationTimes, a = e.pendingLanes & -62914561; 0 < a;) {
			var o = 31 - Ye(a), s = 1 << o, c = i[o];
			c === -1 ? ((s & n) === 0 || (s & r) !== 0) && (i[o] = at(s, t)) : c <= t && (e.expiredLanes |= s), a &= ~s;
		}
		if (t = Xu, n = Q, n = nt(e, e === t ? n : 0, e.cancelPendingCommit !== null || e.timeoutHandle !== -1), r = e.callbackNode, n === 0 || e === t && (Zu === 2 || Zu === 9) || e.cancelPendingCommit !== null) return r !== null && r !== null && Pe(r), e.callbackNode = null, e.callbackPriority = 0;
		if (!(n & 3) || rt(e, n)) {
			if (t = n & -n, t === e.callbackPriority) return t;
			switch (r !== null && Pe(r), pt(n)) {
				case 2:
				case 8:
					n = Be;
					break;
				case 32:
					n = Ve;
					break;
				case 268435456:
					n = Ue;
					break;
				default: n = Ve;
			}
			return r = Af.bind(null, e), n = Ne(n, r), e.callbackPriority = t, e.callbackNode = n, t;
		}
		return r !== null && r !== null && Pe(r), e.callbackPriority = 2, e.callbackNode = null, 2;
	}
	function Af(e, t) {
		if (_d !== 0 && _d !== 5) return e.callbackNode = null, e.callbackPriority = 0, null;
		var n = e.callbackNode;
		if (lf() && e.callbackNode !== n) return null;
		var r = Q;
		return r = nt(e, e === Xu ? r : 0, e.cancelPendingCommit !== null || e.timeoutHandle !== -1), r === 0 ? null : (Nd(e, r, t), kf(e, Le()), e.callbackNode != null && e.callbackNode === n ? Af.bind(null, e) : null);
	}
	function jf(e, t) {
		if (lf()) return null;
		Nd(e, t, !0);
	}
	function Mf() {
		bp(function() {
			X & 6 ? Ne(ze, Df) : Of();
		});
	}
	function Nf() {
		if (wf === 0) {
			var e = Na;
			e === 0 && (e = Qe, Qe <<= 1, !(Qe & 261888) && (Qe = 256)), wf = e;
		}
		return wf;
	}
	function Pf(e) {
		return e == null || typeof e == "symbol" || typeof e == "boolean" ? null : typeof e == "function" ? e : fn(e);
	}
	function Ff(e, t, n, r, i) {
		if (t === "submit" && n && n.stateNode === i) {
			var a = Pf((i[vt] || null).action), o = r.submitter;
			o && (t = (t = o[vt] || null) ? Pf(t.formAction) : o.getAttribute("formAction"), t !== null && (a = t, o = null));
			var s = new Pn("action", "action", null, r, i);
			e.push({
				event: s,
				listeners: [{
					instance: null,
					listener: function() {
						if (r.defaultPrevented) {
							if (wf !== 0) {
								var e = new FormData(i, o);
								Ys(n, {
									pending: !0,
									data: e,
									method: i.method,
									action: a
								}, null, e);
							}
						} else typeof a == "function" && (s.preventDefault(), e = new FormData(i, o), Ys(n, {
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
	for (var If = 0; If < ci.length; If++) {
		var Lf = ci[If];
		li(Lf.toLowerCase(), "on" + (Lf[0].toUpperCase() + Lf.slice(1)));
	}
	li(ei, "onAnimationEnd"), li(ti, "onAnimationIteration"), li(ni, "onAnimationStart"), li("dblclick", "onDoubleClick"), li("focusin", "onFocus"), li("focusout", "onBlur"), li(ri, "onTransitionRun"), li(ii, "onTransitionStart"), li(ai, "onTransitionCancel"), li(oi, "onTransitionEnd"), It("onMouseEnter", ["mouseout", "mouseover"]), It("onMouseLeave", ["mouseout", "mouseover"]), It("onPointerEnter", ["pointerout", "pointerover"]), It("onPointerLeave", ["pointerout", "pointerover"]), Ft("onChange", "change click focusin focusout input keydown keyup selectionchange".split(" ")), Ft("onSelect", "focusout contextmenu dragend focusin keydown keyup mousedown mouseup selectionchange".split(" ")), Ft("onBeforeInput", [
		"compositionend",
		"keypress",
		"textInput",
		"paste"
	]), Ft("onCompositionEnd", "compositionend focusout keydown keypress keyup mousedown".split(" ")), Ft("onCompositionStart", "compositionstart focusout keydown keypress keyup mousedown".split(" ")), Ft("onCompositionUpdate", "compositionupdate focusout keydown keypress keyup mousedown".split(" "));
	var Rf = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange resize seeked seeking stalled suspend timeupdate volumechange waiting".split(" "), zf = new Set("beforetoggle cancel close invalid load scroll scrollend toggle".split(" ").concat(Rf));
	function Bf(e, t) {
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
						mi(e);
					}
					i.currentTarget = null, a = c;
				}
				else for (o = 0; o < r.length; o++) {
					if (s = r[o], c = s.instance, l = s.currentTarget, s = s.listener, c !== a && i.isPropagationStopped()) break e;
					a = s, i.currentTarget = l;
					try {
						a(i);
					} catch (e) {
						mi(e);
					}
					i.currentTarget = null, a = c;
				}
			}
		}
	}
	function $(e, t) {
		var n = t[bt];
		n === void 0 && (n = t[bt] = /* @__PURE__ */ new Set());
		var r = e + "__bubble";
		n.has(r) || (Wf(t, e, 2, !1), n.add(r));
	}
	function Vf(e, t, n) {
		var r = 0;
		t && (r |= 4), Wf(n, e, r, t);
	}
	var Hf = "_reactListening" + Math.random().toString(36).slice(2);
	function Uf(e) {
		if (!e[Hf]) {
			e[Hf] = !0, Nt.forEach(function(t) {
				t !== "selectionchange" && (zf.has(t) || Vf(t, !1, e), Vf(t, !0, e));
			});
			var t = e.nodeType === 9 ? e : e.ownerDocument;
			t === null || t[Hf] || (t[Hf] = !0, Vf("selectionchange", !1, t));
		}
	}
	function Wf(e, t, n, r) {
		switch (Ch(t)) {
			case 2:
				var i = _h;
				break;
			case 8:
				i = vh;
				break;
			default: i = yh;
		}
		n = i.bind(null, t, n, e), i = void 0, !Cn || t !== "touchstart" && t !== "touchmove" && t !== "wheel" || (i = !0), r ? i === void 0 ? e.addEventListener(t, n, !0) : e.addEventListener(t, n, {
			capture: !0,
			passive: i
		}) : i === void 0 ? e.addEventListener(t, n, !1) : e.addEventListener(t, n, { passive: i });
	}
	function Gf(e, t, n, r, i) {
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
					if (s = Dt(c), s === null) return;
					if (l = s.tag, l === 5 || l === 6 || l === 26 || l === 27) {
						r = a = s;
						continue e;
					}
					c = c.parentNode;
				}
			}
			r = r.return;
		}
		bn(function() {
			var r = a, i = hn(n), s = [];
			e: {
				var c = si.get(e);
				if (c !== void 0) {
					var l = Pn, u = e;
					switch (e) {
						case "keypress": if (kn(n) === 0) break e;
						case "keydown":
						case "keyup":
							l = Qn;
							break;
						case "focusin":
							u = "focus", l = Un;
							break;
						case "focusout":
							u = "blur", l = Un;
							break;
						case "beforeblur":
						case "afterblur":
							l = Un;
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
							l = Vn;
							break;
						case "drag":
						case "dragend":
						case "dragenter":
						case "dragexit":
						case "dragleave":
						case "dragover":
						case "dragstart":
						case "drop":
							l = Hn;
							break;
						case "touchcancel":
						case "touchend":
						case "touchmove":
						case "touchstart":
							l = tr;
							break;
						case ei:
						case ti:
						case ni:
							l = Wn;
							break;
						case oi:
							l = nr;
							break;
						case "scroll":
						case "scrollend":
							l = In;
							break;
						case "wheel":
							l = rr;
							break;
						case "copy":
						case "cut":
						case "paste":
							l = Gn;
							break;
						case "gotpointercapture":
						case "lostpointercapture":
						case "pointercancel":
						case "pointerdown":
						case "pointermove":
						case "pointerout":
						case "pointerover":
						case "pointerup":
							l = $n;
							break;
						case "submit":
							l = er;
							break;
						case "toggle":
						case "beforetoggle": l = ir;
					}
					var d = !!(t & 4), f = !d && (e === "scroll" || e === "scrollend"), p = d ? c === null ? null : c + "Capture" : c;
					d = [];
					for (var m = r, h; m !== null;) {
						var g = m;
						if (h = g.stateNode, g = g.tag, g !== 5 && g !== 26 && g !== 27 || h === null || p === null || (g = xn(m, p), g != null && d.push(Kf(m, g, h))), f) break;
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
					if (l = e === "mouseover" || e === "pointerover", c = e === "mouseout" || e === "pointerout", l && n !== mn && (u = n.relatedTarget || n.fromElement) && (Dt(u) || u[yt])) break e;
					(c || l) && (u = i.window === i ? i : (l = i.ownerDocument) ? l.defaultView || l.parentWindow : window, c ? (l = n.relatedTarget || n.toElement, c = r, l = l ? Dt(l) : null, l !== null && (f = o(l), d = l.tag, l !== f || d !== 5 && d !== 27 && d !== 6) && (l = null)) : (c = null, l = r), c !== l && (d = Vn, g = "onMouseLeave", p = "onMouseEnter", m = "mouse", (e === "pointerout" || e === "pointerover") && (d = $n, g = "onPointerLeave", p = "onPointerEnter", m = "pointer"), f = c == null ? u : kt(c), h = l == null ? u : kt(l), u = new d(g, m + "leave", c, n, i), u.target = f, u.relatedTarget = h, g = null, Dt(i) === r && (d = new d(p, m + "enter", l, n, i), d.target = h, d.relatedTarget = f, g = d), f = g, d = c && l ? E(c, l, Jf) : null, c !== null && Yf(s, u, c, d, !1), l !== null && f !== null && Yf(s, f, l, d, !0)));
				}
				e: {
					if (c = r ? kt(r) : window, l = c.nodeName && c.nodeName.toLowerCase(), l === "select" || l === "input" && c.type === "file") var _ = Cr;
					else if (_r(c)) {
						if (wr) _ = Nr;
						else {
							_ = jr;
							var v = Ar;
						}
					} else l = c.nodeName, !l || l.toLowerCase() !== "input" || c.type !== "checkbox" && c.type !== "radio" ? r && ln(r.elementType) && (_ = Cr) : _ = Mr;
					if (_ &&= _(e, r)) {
						vr(s, _, n, i);
						break e;
					}
					v && v(e, c, r);
				}
				switch (v = r ? kt(r) : window, e) {
					case "focusin":
						(_r(v) || v.contentEditable === "true") && (Wr = v, Gr = r, Kr = null);
						break;
					case "focusout":
						Kr = Gr = Wr = null;
						break;
					case "mousedown":
						qr = !0;
						break;
					case "contextmenu":
					case "mouseup":
					case "dragend":
						qr = !1, Jr(s, n, i);
						break;
					case "selectionchange": if (Ur) break;
					case "keydown":
					case "keyup": Jr(s, n, i);
				}
				var y;
				if (or) e: {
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
				else pr ? dr(e, n) && (b = "onCompositionEnd") : e === "keydown" && n.keyCode === 229 && (b = "onCompositionStart");
				b && (lr && n.locale !== "ko" && (pr || b !== "onCompositionStart" ? b === "onCompositionEnd" && pr && (y = On()) : (Tn = i, En = "value" in Tn ? Tn.value : Tn.textContent, pr = !0)), v = qf(r, b), 0 < v.length && (b = new Kn(b, e, null, n, i), s.push({
					event: b,
					listeners: v
				}), y ? b.data = y : (y = fr(n), y !== null && (b.data = y)))), (y = cr ? mr(e, n) : hr(e, n)) && (b = qf(r, "onBeforeInput"), 0 < b.length && (v = new Kn("onBeforeInput", "beforeinput", null, n, i), s.push({
					event: v,
					listeners: b
				}), v.data = y)), Ff(s, e, r, n, i);
			}
			Bf(s, t);
		});
	}
	function Kf(e, t, n) {
		return {
			instance: e,
			listener: t,
			currentTarget: n
		};
	}
	function qf(e, t) {
		for (var n = t + "Capture", r = []; e !== null;) {
			var i = e, a = i.stateNode;
			if (i = i.tag, i !== 5 && i !== 26 && i !== 27 || a === null || (i = xn(e, n), i != null && r.unshift(Kf(e, i, a)), i = xn(e, t), i != null && r.push(Kf(e, i, a))), e.tag === 3) return r;
			e = e.return;
		}
		return [];
	}
	function Jf(e) {
		if (e === null) return null;
		do
			e = e.return;
		while (e && e.tag !== 5 && e.tag !== 27);
		return e || null;
	}
	function Yf(e, t, n, r, i) {
		for (var a = t._reactName, o = []; n !== null && n !== r;) {
			var s = n, c = s.alternate, l = s.stateNode;
			if (s = s.tag, c !== null && c === r) break;
			s !== 5 && s !== 26 && s !== 27 || l === null || (c = l, i ? (l = xn(n, a), l != null && o.unshift(Kf(n, l, c))) : i || (l = xn(n, a), l != null && o.push(Kf(n, l, c)))), n = n.return;
		}
		o.length !== 0 && e.push({
			event: t,
			listeners: o
		});
	}
	var Xf = /\r\n?/g, Zf = /\u0000|\uFFFD/g;
	function Qf(e) {
		return (typeof e == "string" ? e : "" + e).replace(Xf, "\n").replace(Zf, "");
	}
	function $f(e, t) {
		return t = Qf(t), Qf(e) === t;
	}
	function ep(e, t, n, r, a, o) {
		switch (n) {
			case "children":
				if (typeof r == "string") t === "body" || t === "textarea" && r === "" || an(e, r);
				else if (typeof r == "number" || typeof r == "bigint") t !== "body" && an(e, "" + r);
				else return;
				break;
			case "className":
				Ut(e, "class", r);
				break;
			case "tabIndex":
				Ut(e, "tabindex", r);
				break;
			case "dir":
			case "role":
			case "viewBox":
			case "width":
			case "height":
				Ut(e, n, r);
				break;
			case "style":
				cn(e, r, o);
				return;
			case "data": if (t !== "object") {
				Ut(e, "data", r);
				break;
			}
			case "src":
			case "href":
				if (r === "" && (t !== "a" || n !== "href") || r == null || typeof r == "function" || typeof r == "symbol" || typeof r == "boolean") {
					e.removeAttribute(n);
					break;
				}
				r = fn(r), e.setAttribute(n, r);
				break;
			case "action":
			case "formAction":
				if (typeof r == "function") {
					e.setAttribute(n, "javascript:throw new Error('A React form was unexpectedly submitted. If you called form.submit() manually, consider using form.requestSubmit() instead. If you\\'re trying to use event.stopPropagation() in a submit event handler, consider also calling event.preventDefault().')");
					break;
				}
				if (typeof o == "function" && (n === "formAction" ? (t !== "input" && ep(e, t, "name", a.name, a, null), ep(e, t, "formEncType", a.formEncType, a, null), ep(e, t, "formMethod", a.formMethod, a, null), ep(e, t, "formTarget", a.formTarget, a, null)) : (ep(e, t, "encType", a.encType, a, null), ep(e, t, "method", a.method, a, null), ep(e, t, "target", a.target, a, null))), r == null || typeof r == "symbol" || typeof r == "boolean") {
					e.removeAttribute(n);
					break;
				}
				r = fn(r), e.setAttribute(n, r);
				break;
			case "onClick":
				r != null && (e.onclick = pn);
				return;
			case "onScroll":
				r != null && $("scroll", e);
				return;
			case "onScrollEnd":
				r != null && $("scrollend", e);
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
				n = fn(r), e.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", n);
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
				$("beforetoggle", e), $("toggle", e), Ht(e, "popover", r);
				break;
			case "xlinkActuate":
				Wt(e, "http://www.w3.org/1999/xlink", "xlink:actuate", r);
				break;
			case "xlinkArcrole":
				Wt(e, "http://www.w3.org/1999/xlink", "xlink:arcrole", r);
				break;
			case "xlinkRole":
				Wt(e, "http://www.w3.org/1999/xlink", "xlink:role", r);
				break;
			case "xlinkShow":
				Wt(e, "http://www.w3.org/1999/xlink", "xlink:show", r);
				break;
			case "xlinkTitle":
				Wt(e, "http://www.w3.org/1999/xlink", "xlink:title", r);
				break;
			case "xlinkType":
				Wt(e, "http://www.w3.org/1999/xlink", "xlink:type", r);
				break;
			case "xmlBase":
				Wt(e, "http://www.w3.org/XML/1998/namespace", "xml:base", r);
				break;
			case "xmlLang":
				Wt(e, "http://www.w3.org/XML/1998/namespace", "xml:lang", r);
				break;
			case "xmlSpace":
				Wt(e, "http://www.w3.org/XML/1998/namespace", "xml:space", r);
				break;
			case "is":
				Ht(e, "is", r);
				break;
			case "innerText":
			case "textContent": return;
			default: if (!(2 < n.length) || n[0] !== "o" && n[0] !== "O" || n[1] !== "n" && n[1] !== "N") n = un.get(n) || n, Ht(e, n, r);
			else return;
		}
		W = !0;
	}
	function tp(e, t, n, r, a, o) {
		switch (n) {
			case "style":
				cn(e, r, o);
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
				if (typeof r == "string") an(e, r);
				else if (typeof r == "number" || typeof r == "bigint") an(e, "" + r);
				else return;
				break;
			case "onScroll":
				r != null && $("scroll", e);
				return;
			case "onScrollEnd":
				r != null && $("scrollend", e);
				return;
			case "onClick":
				r != null && (e.onclick = pn);
				return;
			case "suppressContentEditableWarning":
			case "suppressHydrationWarning":
			case "innerHTML":
			case "ref":
			case "innerText":
			case "textContent": return;
			default:
				if (!Pt.hasOwnProperty(n)) e: {
					if (n[0] === "o" && n[1] === "n" && (a = n.endsWith("Capture"), o = n.slice(2, a ? n.length - 7 : void 0), t = e[vt] || null, t = t == null ? null : t[n], typeof t == "function" && e.removeEventListener(o, t, a), typeof r == "function")) {
						typeof t != "function" && t !== null && (n in e ? e[n] = null : e.hasAttribute(n) && e.removeAttribute(n)), e.addEventListener(o, r, a);
						break e;
					}
					W = !0, n in e ? e[n] = r : !0 === r ? e.setAttribute(n, "") : Ht(e, n, r);
				}
				return;
		}
		W = !0;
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
				$("error", e), $("load", e);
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
						default: ep(e, t, o, s, n, null);
					}
				}
				a && ep(e, t, "srcSet", n.srcSet, n, null), r && ep(e, t, "src", n.src, n, null);
				return;
			case "input":
				$("invalid", e);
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
						default: ep(e, t, r, d, n, null);
					}
				}
				$t(e, o, c, l, u, s, a, !1);
				return;
			case "select":
				for (a in $("invalid", e), r = s = o = null, n) if (n.hasOwnProperty(a) && (c = n[a], c != null)) switch (a) {
					case "value":
						o = c;
						break;
					case "defaultValue":
						s = c;
						break;
					case "multiple": r = c;
					default: ep(e, t, a, c, n, null);
				}
				t = o, n = s, e.multiple = !!r, t == null ? n != null && tn(e, !!r, n, !0) : tn(e, !!r, t, !1);
				return;
			case "textarea":
				for (s in $("invalid", e), o = a = r = null, n) if (n.hasOwnProperty(s) && (c = n[s], c != null)) switch (s) {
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
					default: ep(e, t, s, c, n, null);
				}
				rn(e, r, a, o);
				return;
			case "option":
				for (l in n) n.hasOwnProperty(l) && (r = n[l], r != null) && (l === "selected" ? e.selected = r && typeof r != "function" && typeof r != "symbol" : ep(e, t, l, r, n, null));
				return;
			case "dialog":
				$("beforetoggle", e), $("toggle", e), $("cancel", e), $("close", e);
				break;
			case "iframe":
			case "object":
				$("load", e);
				break;
			case "video":
			case "audio":
				for (r = 0; r < Rf.length; r++) $(Rf[r], e);
				break;
			case "image":
				$("error", e), $("load", e);
				break;
			case "details":
				$("toggle", e);
				break;
			case "embed":
			case "source":
			case "link": $("error", e), $("load", e);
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
					default: ep(e, t, u, r, n, null);
				}
				return;
			default: if (ln(t)) {
				for (d in n) n.hasOwnProperty(d) && (r = n[d], r !== void 0 && tp(e, t, d, r, n, void 0));
				return;
			}
		}
		for (c in n) n.hasOwnProperty(c) && (r = n[c], r != null && ep(e, t, c, r, n, null));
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
						default: r.hasOwnProperty(m) || ep(e, t, m, null, r, f);
					}
				}
				for (var p in r) {
					var m = r[p];
					if (f = n[p], r.hasOwnProperty(p) && (m != null || f != null)) switch (p) {
						case "type":
							m !== f && (W = !0), o = m;
							break;
						case "name":
							m !== f && (W = !0), a = m;
							break;
						case "checked":
							m !== f && (W = !0), u = m;
							break;
						case "defaultChecked":
							m !== f && (W = !0), d = m;
							break;
						case "value":
							m !== f && (W = !0), s = m;
							break;
						case "defaultValue":
							m !== f && (W = !0), c = m;
							break;
						case "children":
						case "dangerouslySetInnerHTML":
							if (m != null) throw Error(i(137, t));
							break;
						default: m !== f && ep(e, t, p, m, r, f);
					}
				}
				Qt(e, s, c, l, u, d, o, a);
				return;
			case "select":
				for (o in m = s = c = p = null, n) if (l = n[o], n.hasOwnProperty(o) && l != null) switch (o) {
					case "value": break;
					case "multiple": m = l;
					default: r.hasOwnProperty(o) || ep(e, t, o, null, r, l);
				}
				for (a in r) if (o = r[a], l = n[a], r.hasOwnProperty(a) && (o != null || l != null)) switch (a) {
					case "value":
						o !== l && (W = !0), p = o;
						break;
					case "defaultValue":
						o !== l && (W = !0), c = o;
						break;
					case "multiple": o !== l && (W = !0), s = o;
					default: o !== l && ep(e, t, a, o, r, l);
				}
				t = c, n = s, r = m, p == null ? !!r != !!n && (t == null ? tn(e, !!n, n ? [] : "", !1) : tn(e, !!n, t, !0)) : tn(e, !!n, p, !1);
				return;
			case "textarea":
				for (c in m = p = null, n) if (a = n[c], n.hasOwnProperty(c) && a != null && !r.hasOwnProperty(c)) switch (c) {
					case "value":
					case "children": break;
					default: ep(e, t, c, null, r, a);
				}
				for (s in r) if (a = r[s], o = n[s], r.hasOwnProperty(s) && (a != null || o != null)) switch (s) {
					case "value":
						a !== o && (W = !0), p = a;
						break;
					case "defaultValue":
						a !== o && (W = !0), m = a;
						break;
					case "children": break;
					case "dangerouslySetInnerHTML":
						if (a != null) throw Error(i(91));
						break;
					default: a !== o && ep(e, t, s, a, r, o);
				}
				nn(e, p, m);
				return;
			case "option":
				for (var h in n) p = n[h], n.hasOwnProperty(h) && p != null && !r.hasOwnProperty(h) && (h === "selected" ? e.selected = !1 : ep(e, t, h, null, r, p));
				for (l in r) p = r[l], m = n[l], r.hasOwnProperty(l) && p !== m && (p != null || m != null) && (l === "selected" ? (p !== m && (W = !0), e.selected = p && typeof p != "function" && typeof p != "symbol") : ep(e, t, l, p, r, m));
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
				for (var g in n) p = n[g], n.hasOwnProperty(g) && p != null && !r.hasOwnProperty(g) && ep(e, t, g, null, r, p);
				for (u in r) if (p = r[u], m = n[u], r.hasOwnProperty(u) && p !== m && (p != null || m != null)) switch (u) {
					case "children":
					case "dangerouslySetInnerHTML":
						if (p != null) throw Error(i(137, t));
						break;
					default: ep(e, t, u, p, r, m);
				}
				return;
			default: if (ln(t)) {
				for (var _ in n) p = n[_], n.hasOwnProperty(_) && p !== void 0 && !r.hasOwnProperty(_) && tp(e, t, _, void 0, r, p);
				for (d in r) p = r[d], m = n[d], !r.hasOwnProperty(d) || p === m || p === void 0 && m === void 0 || tp(e, t, d, p, r, m);
				return;
			}
		}
		for (var v in n) p = n[v], n.hasOwnProperty(v) && p != null && !r.hasOwnProperty(v) && ep(e, t, v, null, r, p);
		for (f in r) p = r[f], m = n[f], !r.hasOwnProperty(f) || p === m || p == null && m == null || ep(e, t, f, p, r, m);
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
		return n = lp(n).createElement(e), n[_t] = r, n[vt] = t, np(n, e, t), jt(n), n;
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
						a[wt] || s === "SCRIPT" || s === "STYLE" || s === "LINK" && a.rel.toLowerCase() === "stylesheet" || n.removeChild(a), a = o;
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
		return t = typeof t == "number" ? { duration: t } : D({}, t), t.pseudoElement = this._selector, this._scope.animate(e, t);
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
		var a = Dt(i);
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
		return e & Node.DOCUMENT_POSITION_PRECEDING ? ((t = !!a) && !(t = a === n) && (t = E(n, a, T), t === null ? t = !1 : (h(t, !0, C, a, n), a = x, x = null, t = a !== null)), t) : e & Node.DOCUMENT_POSITION_FOLLOWING ? ((t = !!a) && !(t = a === r) && (t = E(r, a, T), t === null ? t = !1 : (h(t, !0, w, a, r), a = x, S = x = null, t = a !== null)), t) : !1;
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
					nm(n), Et(n);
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
			} else if (!e[wt]) switch (t) {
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
			n.hasOwnProperty(r) && i != null && ep(e, t, r, null, rp, i);
		}
		n.dangerouslySetInnerHTML != null && (e.textContent = ""), e.onclick === pn && (e.onclick = null), Et(e);
	}
	function _m(e) {
		for (var t = e.attributes; t.length;) e.removeAttributeNode(t[0]);
		Et(e);
	}
	var vm = /* @__PURE__ */ new Map(), ym = /* @__PURE__ */ new Set();
	function bm(e) {
		if (typeof e.getRootNode == "function") {
			var t = e.getRootNode();
			if (t.nodeType === 9 || t.nodeType === 11) return t;
		}
		return e.nodeType === 9 ? e : e.ownerDocument;
	}
	var xm = z.d;
	z.d = {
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
		var e = xm.f(), t = Ld();
		return e || t;
	}
	function Cm(e) {
		var t = Ot(e);
		t !== null && t.tag === 5 && t.type === "form" ? Zs(t) : xm.r(e);
	}
	var wm = typeof document > "u" ? null : document;
	function Tm(e, t, n) {
		var r = wm;
		if (r && typeof t == "string" && t) {
			var i = Zt(t);
			i = "link[rel=\"" + e + "\"][href=\"" + i + "\"]", typeof n == "string" && (i += "[crossorigin=\"" + n + "\"]"), ym.has(i) || (ym.add(i), e = {
				rel: e,
				crossOrigin: n,
				href: t
			}, r.querySelector(i) === null && (t = r.createElement("link"), np(t, "link", e), jt(t), r.head.appendChild(t)));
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
			var i = "link[rel=\"preload\"][as=\"" + Zt(t) + "\"]";
			t === "image" && n && n.imageSrcSet ? (i += "[imagesrcset=\"" + Zt(n.imageSrcSet) + "\"]", typeof n.imageSizes == "string" && (i += "[imagesizes=\"" + Zt(n.imageSizes) + "\"]")) : i += "[href=\"" + Zt(e) + "\"]";
			var a = i;
			switch (t) {
				case "style":
					a = Pm(e);
					break;
				case "script": a = Rm(e);
			}
			if (!(vm.has(a) || (e = D({
				rel: "preload",
				href: t === "image" && n && n.imageSrcSet ? void 0 : e,
				as: t
			}, n), vm.set(a, e), r.querySelector(i) !== null || t === "style" && r.querySelector(Fm(a)) || t === "script" && r.querySelector(zm(a))))) {
				var o = r.createElement("link");
				np(o, "link", e), t === "style" && (o[Tt] = !0, o.onload = o.onerror = function() {
					Mt(o);
				}), jt(o), r.head.appendChild(o);
			}
		}
	}
	function km(e, t) {
		xm.m(e, t);
		var n = wm;
		if (n && e) {
			var r = t && typeof t.as == "string" ? t.as : "script", i = "link[rel=\"modulepreload\"][as=\"" + Zt(r) + "\"][href=\"" + Zt(e) + "\"]", a = i;
			switch (r) {
				case "audioworklet":
				case "paintworklet":
				case "serviceworker":
				case "sharedworker":
				case "worker":
				case "script": a = Rm(e);
			}
			if (!vm.has(a) && (e = D({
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
				r = n.createElement("link"), np(r, "link", e), jt(r), n.head.appendChild(r);
			}
		}
	}
	function Am(e, t, n) {
		xm.S(e, t, n);
		var r = wm;
		if (r && e) {
			var i = At(r).hoistableStyles, a = Pm(e);
			t ||= "default";
			var o = i.get(a);
			if (!o) {
				var s = {
					loading: 0,
					preload: null
				};
				if (o = r.querySelector(Fm(a))) s.loading = 5;
				else {
					e = D({
						rel: "stylesheet",
						href: e,
						"data-precedence": t
					}, n), (n = vm.get(a)) && Hm(e, n);
					var c = o = r.createElement("link");
					jt(c), np(c, "link", e), c._p = new Promise(function(e, t) {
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
			var r = At(n).hoistableScripts, i = Rm(e), a = r.get(i);
			a || (a = n.querySelector(zm(i)), a || (e = D({
				src: e,
				async: !0
			}, t), (t = vm.get(i)) && Um(e, t), a = n.createElement("script"), jt(a), np(a, "link", e), n.head.appendChild(a)), a = {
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
			var r = At(n).hoistableScripts, i = Rm(e), a = r.get(i);
			a || (a = n.querySelector(zm(i)), a || (e = D({
				src: e,
				async: !0,
				type: "module"
			}, t), (t = vm.get(i)) && Um(e, t), a = n.createElement("script"), jt(a), np(a, "link", e), n.head.appendChild(a)), a = {
				type: "script",
				instance: a,
				count: 1,
				state: null
			}, r.set(i, a));
		}
	}
	function Nm(e, t, n, r) {
		var a = (a = be.current) ? bm(a) : null;
		if (!a) throw Error(i(446));
		switch (e) {
			case "meta":
			case "title": return null;
			case "style": return typeof n.precedence == "string" && typeof n.href == "string" ? (n = Pm(n.href), t = At(a).hoistableStyles, r = t.get(n), r || (r = {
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
					var o = At(a).hoistableStyles, s = o.get(e);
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
			case "script": return t = n.async, n = n.src, typeof n == "string" && t && typeof t != "function" && typeof t != "symbol" ? (n = Rm(n), t = At(a).hoistableScripts, r = t.get(n), r || (r = {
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
		return "href=\"" + Zt(e) + "\"";
	}
	function Fm(e) {
		return "link[rel=\"stylesheet\"][" + e + "]";
	}
	function Im(e) {
		return D({}, e, {
			"data-precedence": e.precedence,
			precedence: null
		});
	}
	function Lm(e, t, n, r) {
		if (t = e.querySelector("link[rel=\"preload\"][as=\"style\"][" + t + "]")) {
			if (!0 !== t[Tt]) {
				r.loading = 1;
				return;
			}
		} else t = e.createElement("link"), t[Tt] = !0, t.onload = t.onerror = Mt.bind(null, t), np(t, "link", n), jt(t), e.head.appendChild(t);
		r.preload = t, t.addEventListener("load", function() {
			return r.loading |= 1;
		}), t.addEventListener("error", function() {
			return r.loading |= 2;
		});
	}
	function Rm(e) {
		return "[src=\"" + Zt(e) + "\"]";
	}
	function zm(e) {
		return "script[async]" + e;
	}
	function Bm(e, t, n) {
		if (t.count++, t.instance === null) switch (t.type) {
			case "style":
				var r = e.querySelector("style[data-href~=\"" + Zt(n.href) + "\"]");
				if (r) return t.instance = r, jt(r), r;
				var a = D({}, n, {
					"data-href": n.href,
					"data-precedence": n.precedence,
					href: null,
					precedence: null
				});
				return r = (e.ownerDocument || e).createElement("style"), jt(r), np(r, "style", a), Vm(r, n.precedence, e), t.instance = r;
			case "stylesheet":
				a = Pm(n.href);
				var o = e.querySelector(Fm(a));
				if (o) return t.state.loading |= 4, t.instance = o, jt(o), o;
				r = Im(n), (a = vm.get(a)) && Hm(r, a), o = (e.ownerDocument || e).createElement("link"), jt(o);
				var s = o;
				return s._p = new Promise(function(e, t) {
					s.onload = e, s.onerror = t;
				}), np(o, "link", r), t.state.loading |= 4, Vm(o, n.precedence, e), t.instance = o;
			case "script": return o = Rm(n.src), (a = e.querySelector(zm(o))) ? (t.instance = a, jt(a), a) : (r = n, (a = vm.get(o)) && (r = D({}, n), Um(r, a)), e = e.ownerDocument || e, a = e.createElement("script"), jt(a), np(a, "link", r), e.head.appendChild(a), t.instance = a);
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
			if (!(a[wt] || a[_t] || e === "link" && a.getAttribute("rel") === "stylesheet") && a.namespaceURI !== "http://www.w3.org/2000/svg") {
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
					t = a._p, typeof t == "object" && t && typeof t.then == "function" && (e.count++, e = nh.bind(e), t.then(e, e)), n.state.loading |= 4, n.instance = a, jt(a);
					return;
				}
				a = t.ownerDocument || t, r = Im(r), (i = vm.get(i)) && Hm(r, i), a = a.createElement("link"), jt(a);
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
		$$typeof: N,
		Provider: null,
		Consumer: null,
		_currentValue: pe,
		_currentValue2: pe,
		_threadCount: 0
	};
	function ch(e, t, n, r, i, a, o, s, c) {
		this.tag = 1, this.containerInfo = e, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = -1, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = st(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = st(0), this.hiddenUpdates = st(null), this.identifierPrefix = r, this.onUncaughtError = i, this.onCaughtError = a, this.onRecoverableError = o, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = c, this.transitionTypes = null, this.incompleteTransitions = /* @__PURE__ */ new Map();
	}
	function lh(e, t, n, r, i, a, o, s, c, l, u, d) {
		return e = new ch(e, t, n, o, c, l, u, d, s), t = 1, !0 === a && (t |= 24), a = Ei(3, null, null, t), e.current = a, a.stateNode = e, t = Ea(), t.refCount++, e.pooledCache = t, t.refCount++, a.memoizedState = {
			element: r,
			isDehydrated: n,
			cache: t
		}, co(a), e;
	}
	function uh(e) {
		return e ? (e = wi, e) : wi;
	}
	function dh(e, t, n, r, i, a) {
		i = uh(i), r.context === null ? r.context = i : r.pendingContext = i, r = uo(t), r.payload = { element: n }, a = a === void 0 ? null : a, a !== null && (r.callback = a), n = fo(e, r, t), n !== null && (Md(n, e, t), po(n, e, t));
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
			var t = xi(e, 67108864);
			t !== null && Md(t, e, 67108864), ph(e, 67108864);
		}
	}
	function hh(e) {
		if (e.tag === 13 || e.tag === 31) {
			var t = kd();
			t = ft(t);
			var n = xi(e, t);
			n !== null && Md(n, e, t), ph(e, t);
		}
	}
	var gh = !0;
	function _h(e, t, n, r) {
		var i = R.T;
		R.T = null;
		var a = z.p;
		try {
			z.p = 2, yh(e, t, n, r);
		} finally {
			z.p = a, R.T = i;
		}
	}
	function vh(e, t, n, r) {
		var i = R.T;
		R.T = null;
		var a = z.p;
		try {
			z.p = 8, yh(e, t, n, r);
		} finally {
			z.p = a, R.T = i;
		}
	}
	function yh(e, t, n, r) {
		if (gh) {
			var i = bh(r);
			if (i === null) Gf(e, t, r, xh, n), Mh(e, r);
			else if (Ph(i, e, t, n, r)) r.stopPropagation();
			else if (Mh(e, r), t & 4 && -1 < jh.indexOf(e)) {
				for (; i !== null;) {
					var a = Ot(i);
					if (a !== null) switch (a.tag) {
						case 3:
							if (a = a.stateNode, a.current.memoizedState.isDehydrated) {
								var o = tt(a.pendingLanes);
								if (o !== 0) {
									var s = a;
									for (s.pendingLanes |= 2, s.entangledLanes |= 2; o;) {
										var c = 1 << 31 - Ye(o);
										s.entanglements[1] |= c, o &= ~c;
									}
									Tf(a), !(X & 6) && (md = Le() + 500, Ef(0, !1));
								}
							}
							break;
						case 31:
						case 13: s = xi(a, 2), s !== null && Md(s, a, 2), Ld(), ph(a, 2);
					}
					if (a = bh(r), a === null && Gf(e, t, r, xh, n), a === i) break;
					i = a;
				}
				i !== null && r.stopPropagation();
			} else Gf(e, t, r, null, n);
		}
	}
	function bh(e) {
		return e = hn(e), Sh(e);
	}
	var xh = null;
	function Sh(e) {
		if (xh = null, e = Dt(e), e !== null) {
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
			case "message": switch (Re()) {
				case ze: return 2;
				case Be: return 8;
				case Ve:
				case He: return 32;
				case Ue: return 268435456;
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
		}, t !== null && (t = Ot(t), t !== null && mh(t)), e) : (e.eventSystemFlags |= r, t = e.targetContainers, i !== null && t.indexOf(i) === -1 && t.push(i), e);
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
		var t = Dt(e.target);
		if (t !== null) {
			var n = o(t);
			if (n !== null) {
				if (t = n.tag, t === 13) {
					if (t = s(n), t !== null) {
						e.blockedOn = t, ht(e.priority, function() {
							hh(n);
						});
						return;
					}
				} else if (t === 31) {
					if (t = c(n), t !== null) {
						e.blockedOn = t, ht(e.priority, function() {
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
				mn = r, n.target.dispatchEvent(r), mn = null;
			} else return t = Ot(n), t !== null && mh(t), e.blockedOn = n, !1;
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
				var a = Ot(n);
				a !== null && (e.splice(t, 3), t -= 3, Ys(a, {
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
			var i = n[r], a = n[r + 1], o = i[vt] || null;
			if (typeof a == "function") o || Vh(n);
			else if (o) {
				var s = null;
				if (a && a.hasAttribute("formAction")) {
					if (i = a, o = a[vt] || null) s = o.formAction;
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
		dh(t.current, kd(), e, t, null, null);
	}, Gh.prototype.unmount = Wh.prototype.unmount = function() {
		var e = this._internalRoot;
		if (e !== null) {
			this._internalRoot = null;
			var t = e.containerInfo;
			dh(e.current, 2, null, e, null, null), Ld(), t[yt] = null;
		}
	};
	function Gh(e) {
		this._internalRoot = e;
	}
	Gh.prototype.unstable_scheduleHydration = function(e) {
		if (e) {
			var t = mt();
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
	z.findDOMNode = function(e) {
		var t = e._reactInternals;
		if (t === void 0) throw typeof e.render == "function" ? Error(i(188)) : (e = Object.keys(e).join(","), Error(i(268, e)));
		return e = d(t), e = e === null ? null : p(e), e = e === null ? null : e.stateNode, e;
	};
	var qh = {
		bundleType: 0,
		version: "19.3.1",
		rendererPackageName: "react-dom",
		currentDispatcherRef: R,
		reconcilerVersion: "19.3.1"
	};
	if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u") {
		var Jh = __REACT_DEVTOOLS_GLOBAL_HOOK__;
		if (!Jh.isDisabled && Jh.supportsFiber) try {
			Ke = Jh.inject(qh), qe = Jh;
		} catch {}
	}
	e.createRoot = function(e, t) {
		if (!a(e)) throw Error(i(299));
		var n = !1, r = "", o = vc, s = yc, c = bc;
		return t != null && (!0 === t.unstable_strictMode && (n = !0), t.identifierPrefix !== void 0 && (r = t.identifierPrefix), t.onUncaughtError !== void 0 && (o = t.onUncaughtError), t.onCaughtError !== void 0 && (s = t.onCaughtError), t.onRecoverableError !== void 0 && (c = t.onRecoverableError)), t = lh(e, 1, !1, null, null, n, r, null, o, s, c, Uh), e[yt] = t.current, Uf(e), new Wh(t);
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
})), _ = /* @__PURE__ */ c(u(), 1), v = g(), y = "factory.workspace.parentPath.v1", b = "Der zuletzt gewählte Ordner ist nicht mehr erreichbar. Der Startwert gilt; der Pfad lässt sich neu wählen.";
function x(e) {
	try {
		return String(e?.getItem?.("factory.workspace.parentPath.v1") || "").trim();
	} catch {
		return "";
	}
}
function S(e, t) {
	let n = String(t || "").trim();
	if (!n) return "";
	try {
		e?.setItem?.(y, n);
	} catch {}
	return n;
}
function C({ seed: e = "", remembered: t = "" } = {}) {
	return [e, t].map((e) => String(e || "").trim()).find(Boolean) || "";
}
function w({ remembered: e = "", failed: t = !1 } = {}) {
	let n = String(e || "").trim();
	return t ? {
		path: "",
		notice: b,
		retry: !!n
	} : {
		path: n,
		notice: "",
		retry: !1
	};
}
function T({ kind: e = "press", key: t = "", onBackdrop: n = !1 } = {}) {
	return e === "key" ? t === "Escape" ? "close" : null : n ? "close" : null;
}
function E() {
	return {
		healthFilter: null,
		focusAgent: null,
		focusKey: null,
		drawer: {
			open: !1,
			kind: null,
			title: "",
			payload: null,
			returnToId: null
		}
	};
}
var D = /\b(?:exit|job-|Baumfehler|Gatefehler|invalid_contract|Runtime-Parity|status|code)\b/i;
function O(e) {
	return String(e || "").replace(/\s+/g, " ").trim().split(/(?<=[.!?…])\s+/).filter(Boolean);
}
function k(e, { maxSentences: t = 2, max: n = 220 } = {}) {
	let r = String(e ?? "").replace(/\s+/g, " ").trim();
	if (!r) return {
		text: "",
		facts: [],
		raw: "",
		truncated: !1
	};
	let i = [], a = r.replace(/\(([^()]*)\)/g, (e, t) => D.test(t) ? (i.push(t.trim()), " ") : e);
	a = a.replace(/\bjob-[a-z0-9-]{4,}\b/gi, (e) => (i.push(e), " ")), a = a.replace(/\s+([.,;:!?])/g, "$1").replace(/\s+/g, " ").trim();
	let o = O(a), s = o.slice(0, Math.max(1, t)).join(" ").trim();
	s ||= r;
	let c = o.length > t;
	if (s.length > n) {
		let e = s.lastIndexOf(". ", n);
		s = e > 40 ? s.slice(0, e + 1) : s.slice(0, n - 1).trimEnd() + "…", c = !0;
	}
	return {
		text: s,
		facts: [...new Set(i)],
		raw: r,
		truncated: c
	};
}
var A = {
	blocked: "Blockiert",
	running: "Läuft",
	queued: "Angereiht",
	complete: "Abgeschlossen",
	failed: "Gescheitert"
};
function j({ state: e = "", index: t = 0, total: n = 0, replanPending: r = !1, revision: i = 1 } = {}) {
	let a = A[String(e || "")] || "", o = Number(n) > 0 ? Number(n) : 0, s = o ? `Stufe ${Math.min(Number(t) + 1, o)} von ${o}` : "", c = "";
	return c = a && s ? e === "complete" ? `${a} nach ${o} Stufen` : `${a} in ${s}` : a || (s ? `In ${s}` : ""), r && (c += " — die Neuplanung läuft"), Number(i) > 1 && (c += ` — überarbeitet (Revision ${Number(i)})`), c ? c + "." : "";
}
// factory/web/ui/registry.js
var M = /* @__PURE__ */ new Set([
	"topbar",
	"sidebar",
	"rail",
	"monitor",
	"stage",
	"overlay"
]), ee = (e, t) => (e.order ?? 100) - (t.order ?? 100) || String(e.id).localeCompare(String(t.id));
function te(e, t) {
	if (!M.has(e)) throw Error(`Registry: unbekannter Bereich "${e}"`);
	let n = String(t?.id || "");
	if (!n) throw Error(`Registry: ${e} ohne id`);
	if (t.group !== !0 && typeof t.mount != "function") throw Error(`Registry: ${e}/${n} ohne mount`);
	return Object.freeze({
		...t,
		id: n,
		area: e
	});
}
function N() {
	let e = new Map([...M].map((e) => [e, []])), t = /* @__PURE__ */ new Set();
	return {
		add: (n, r) => {
			let i = te(n, r), a = `${n}/${i.id}`;
			if (t.has(a)) throw Error(`Registry: doppelte id ${a}`);
			return t.add(a), e.get(n).push(i), i;
		},
		set(n, r) {
			let i = te(n, r), a = e.get(n);
			if (a.length) throw Error(`Registry: ${n} ist bereits belegt (${a[0].id})`);
			return t.add(`${n}/${i.id}`), a.push(i), i;
		},
		list(t) {
			if (!M.has(t)) throw Error(`Registry: unbekannter Bereich "${t}"`);
			return e.get(t).slice().sort(ee);
		},
		first(e) {
			return this.list(e)[0] || null;
		},
		ids() {
			return [...t].sort();
		}
	};
}
// factory/ui/core.js
var P = (e) => document.getElementById(e), F = (e) => String(e ?? "").replace(/[&<>"']/g, (e) => ({
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	"\"": "&quot;",
	"'": "&#39;"
})[e]), ne = 2400, re = 45, ie = 60;
function ae(e) {
	return Math.max(ne, String(e).length * re);
}
function I(e, { severity: t = "info" } = {}) {
	let n = P("toast"), r = String(e ?? "");
	return !n || !r || (n.setAttribute?.("role", t === "error" ? "alert" : "status"), n.setAttribute?.("aria-live", t === "error" ? "assertive" : "polite"), n.setAttribute?.("data-severity", t), n.textContent === r ? (n.textContent = "", clearTimeout(I.repeatTimer), I.repeatTimer = setTimeout(() => {
		n.textContent = r;
	}, ie)) : (clearTimeout(I.repeatTimer), I.repeatTimer = null, n.textContent = r), n.classList.add("show"), clearTimeout(I.timer), I.timer = setTimeout(() => n.classList.remove("show"), ae(r))), r;
}
var oe = {
	400: "Eingabe prüfen",
	401: "Anmeldung prüfen",
	403: "Zugang prüfen",
	404: "Eintrag neu auswählen",
	409: "Zustand neu laden, dann erneut versuchen",
	413: "Eingabe verkleinern",
	429: "kurz warten, dann erneut versuchen"
}, se = {
	forbidden: "Zugang prüfen",
	not_found: "Eintrag neu auswählen",
	unknown_role: "Rolle neu auswählen",
	session_required: "Session anlegen oder auswählen",
	session_closed: "andere Session wählen",
	too_large: "Eingabe verkleinern",
	patch_disabled: "diese Änderung ist gesperrt"
};
function ce(e, t, n) {
	return n ? `Feld "${n}" korrigieren` : se[t] || oe[e] || (e >= 500 ? "erneut versuchen" : "");
}
function le(e, { status: t = 0, code: n = null, feld: r = null, nextAction: i = "" } = {}) {
	let a = Error(e);
	return a.status = t, a.code = n, a.feld = r, a.nextAction = i || ce(t, n, r), a;
}
async function L(e, t) {
	let n;
	try {
		n = await fetch(e, t);
	} catch {
		throw le("Server nicht erreichbar", { nextAction: "Daemon starten oder Verbindung prüfen" });
	}
	let r = await n.json().catch(() => ({}));
	if (!n.ok) throw le(r.error || "HTTP " + n.status, {
		status: n.status,
		code: r.code || "http_" + n.status,
		feld: r.feld || null,
		nextAction: r.nextAction || ""
	});
	return r;
}
function ue(e, t = "") {
	let n = (t ? t + ": " : "") + (e?.message || "Unbekannter Fehler"), r = e?.feld ? " [Feld: " + e.feld + "]" : "", i = e?.nextAction ? " — " + e.nextAction : "", a = n + r + i;
	return I(a, { severity: "error" }), a;
}
// factory/ui/cast.js
var de = Object.freeze([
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
		perspective: "Der Solo Developer",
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
]), fe = new Map(de.map((e) => [e.role, e])), R = Object.freeze({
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
}), z = Object.freeze(Object.fromEntries(de.flatMap((e) => (e.aliases || []).map((t) => [t, e.role])))), pe = Object.freeze({ kuro: "orchestrator" }), me = Object.freeze({
	...z,
	...pe
}), he = Object.freeze({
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
}), ge = Object.freeze({
	...Object.fromEntries(Object.entries(R).map(([e, t]) => [e, {
		name: t.name,
		tone: t.tone,
		accent: he[e]
	}])),
	...Object.fromEntries(de.map((e) => [e.role, {
		name: e.name,
		tone: e.tone,
		accent: e.accent,
		perspective: e.perspective,
		portrait: e.id
	}]))
});
Object.freeze([
	...de.map((e) => e.role),
	...Object.keys(R),
	...Object.keys(z)
]), Object.freeze({
	orchestrator: Object.freeze(["Kuro"]),
	editor: Object.freeze(["Yui"]),
	crosscheck: Object.freeze(["Nao"])
});
var _e = Object.freeze({
	"department-manager": "department-manager",
	"team-lead": "team-lead",
	thinker: "thinker",
	atomizer: "atomizer",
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
}), B = Object.freeze({
	..._e,
	...Object.fromEntries(de.map((e) => [e.role, e.id])),
	...Object.fromEntries(Object.entries(z).map(([e, t]) => [e, fe.get(t)?.id || t]))
}), ve = Object.freeze([.../* @__PURE__ */ new Set([
	...de.map((e) => e.id),
	...Object.values(B),
	"runner"
])]), ye = Object.freeze({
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
}), be = Object.freeze([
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
	name: V(e),
	accent: Oe(e),
	portrait: Ee(B[e])
})));
new Map(be.map((e, t) => [e.role, t]));
var xe = 12, Se = Object.freeze({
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
function Ce(e) {
	let t = String(e ?? ""), n = 0;
	for (let e of t) n = n * 31 + e.charCodeAt(0) >>> 0;
	return n;
}
function we(e) {
	let t = String(e || "").trim().toLowerCase();
	return me[t] || t;
}
function Te(e) {
	let t = we(e);
	return B[t] || ve[Ce(t) % ve.length];
}
function Ee(e) {
	return "/ui/agent-" + (ve.includes(e) ? e : "runner") + ".png";
}
function De(e) {
	return Ee(Te(e));
}
function Oe(e) {
	let t = we(e);
	return ge[t]?.accent || he[t] || [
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
	][Ce(t) % xe];
}
function V(e) {
	let t = we(e);
	return ge[t]?.name || ye[B[t]]?.archetype || String(e || "");
}
function ke(e) {
	return ge[we(e)]?.tone || "trocken";
}
function Ae(e) {
	return Se[ke(e)] || "sachlich";
}
function je(e) {
	let t = we(e);
	return Object.entries(z).filter(([, e]) => e === t).map(([e]) => e);
}
function Me(e) {
	let t = String(e || "").trim(), n = we(t), r = ge[n] || null;
	return {
		role: t,
		canonicalRole: n,
		name: V(t),
		tone: r?.tone || "trocken",
		accent: r?.accent || Oe(t),
		portrait: Te(t),
		perspective: r?.perspective || "",
		legacy: t !== n && !!r
	};
}
function Ne(e = []) {
	let t = /* @__PURE__ */ new Set(), n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Set(), i = [];
	for (let t of e) {
		let e = typeof t == "string" ? t : String(t?.id ?? ""), n = typeof t == "string" ? "" : String(t?.role ?? ""), a = typeof t == "string" ? 0 : Number(t?.seat ?? t?.slot) || 0;
		e && !r.has(e) && (r.add(e), i.push({
			id: e,
			role: n,
			seat: a
		}));
	}
	i.sort((e, t) => e.seat - t.seat || (e.id < t.id ? -1 : +(e.id > t.id)));
	let a = [];
	for (let e of i) {
		let r = ve.indexOf(B[e.role]);
		r >= 0 && !t.has(r) ? (t.add(r), n.set(e.id, ve[r])) : a.push(e);
	}
	let o = ve.indexOf("runner");
	for (let e of a) {
		let r = B[e.role] ? o : Ce(e.id) % ve.length;
		for (let i = 0; i < ve.length; i += 1) {
			let a = (r + i) % ve.length;
			if (!t.has(a)) {
				t.add(a), n.set(e.id, ve[a]);
				break;
			}
		}
	}
	return n;
}
var Pe = Object.freeze(["orchestrator", "legacy-shinon"]);
function Fe(e) {
	let t = String(e || "");
	if (!Pe.includes(t)) return null;
	let n = Me(t);
	return Object.freeze({
		id: n.portrait,
		role: t,
		name: n.name,
		accent: n.accent,
		perspective: n.perspective
	});
}
Object.freeze(Object.fromEntries(Pe.map((e) => [e, Fe(e)])));
// factory/ui/format.js
var Ie = (e) => String(e).padStart(2, "0"), Le = () => {
	let e = /* @__PURE__ */ new Date();
	return Ie(e.getHours()) + ":" + Ie(e.getMinutes()) + ":" + Ie(e.getSeconds());
}, Re = (e) => {
	if (!e) return "—";
	let t = new Date(e);
	return Number.isNaN(t.getTime()) ? e : Ie(t.getHours()) + ":" + Ie(t.getMinutes()) + ":" + Ie(t.getSeconds());
}, ze = (e) => {
	if (!e) return "—";
	let t = new Date(e);
	return Number.isNaN(t.getTime()) ? String(e) : `${Ie(t.getDate())}.${Ie(t.getMonth() + 1)}.${t.getFullYear()}`;
};
function Be(e = {}, { compact: t = !1 } = {}) {
	let n = e.archivedAt, r = t ? e.purgeAfter : e.expiresAt || e.purgeAfter;
	if (t) {
		let t = e.daysLeft ?? 0;
		return `Archiv ${n ? ze(n) : "?"} · ${r ? `${t} T` : "ohne Frist"}`;
	}
	let i = n ? `Archiviert ${ze(n)}` : "Archivdatum unbekannt", a = r ? `löscht ${ze(r)}` : "keine Löschfrist", o = r && Number.isFinite(Number(e.daysLeft)) ? `${e.daysLeft} T` : "";
	return `${i} · ${a}${o ? ` · ${o}` : ""}`;
}
var Ve = (e) => e >= 1e3 ? (e / 1e3).toFixed(e >= 1e4 ? 0 : 1) + "k" : String(e || 0), He = {
	data: "gespeichert",
	process: "Umgebung",
	secret: "Geheimnis"
}, Ue = (e) => He[String(e || "")] || (e ? String(e) : "—"), We = {
	valid: "gültig",
	invalid: "ungültig",
	unknown: "unklar",
	error: "nicht prüfbar"
}, Ge = (e) => We[String(e || "")] || "unklar";
function Ke(e) {
	if (!e) return "";
	let t = Date.now() - new Date(e).getTime();
	if (!Number.isFinite(t) || t < 0) return "";
	let n = Math.floor(t / 1e3);
	if (n < 60) return n + "s";
	let r = Math.floor(n / 60);
	return r < 60 ? r + "m" : Math.floor(r / 60) + "h";
}
function qe(e) {
	if (!e.finishedAt) return Ke(e.createdAt);
	let t = new Date(e.finishedAt).getTime() - new Date(e.createdAt).getTime();
	return !Number.isFinite(t) || t < 0 ? "" : t < 1e3 ? Math.round(t) + "ms" : Math.round(t / 1e3) + "s";
}
// factory/ui/store-selectors.js
function Je(e, t) {
	if (Object.is(e, t)) return !0;
	if (!e || !t || typeof e != "object" || typeof t != "object") return !1;
	if (Array.isArray(e) || Array.isArray(t)) {
		if (!Array.isArray(e) || !Array.isArray(t) || e.length !== t.length) return !1;
		for (let n = 0; n < e.length; n += 1) if (!Object.is(e[n], t[n])) return !1;
		return !0;
	}
	let n = Object.keys(e), r = Object.keys(t);
	if (n.length !== r.length) return !1;
	for (let r = 0; r < n.length; r += 1) {
		let i = n[r];
		if (!Object.hasOwn(t, i) || !Object.is(e[i], t[i])) return !1;
	}
	return !0;
}
var Ye = /* @__PURE__ */ new Set([
	"queued",
	"running",
	"waiting"
]);
function Xe(e, t, { allowAny: n = !1 } = {}) {
	let r = String(t || "");
	return !n && !r ? null : (Array.isArray(e) ? e : []).find((e) => e && e.role === "orchestrator" && String(e.jobKind || "work") !== "skill_outjob" && Ye.has(e.state) && (n || e.sessionId === r)) || null;
}
function Ze({ itemCount: e = 0, itemHeight: t = 44, scrollTop: n = 0, viewportHeight: r = 320, overscan: i = 4, threshold: a = 40 } = {}) {
	let o = Math.max(0, Number(e) || 0), s = Math.max(16, Number(t) || 44);
	if (o === 0) return {
		virtualized: !1,
		startIndex: 0,
		endIndex: 0,
		topPx: 0,
		bottomPx: 0
	};
	if (o <= a) return {
		virtualized: !1,
		startIndex: 0,
		endIndex: o,
		topPx: 0,
		bottomPx: 0
	};
	let c = Math.max(s, Number(r) || 320), l = Math.max(0, Number(n) || 0), u = Math.floor(l / s) - i, d = Math.ceil((l + c) / s) + i, f = Math.max(0, Math.min(o - 1, u)), p = Math.max(f + 1, Math.min(o, d));
	return {
		virtualized: !0,
		startIndex: f,
		endIndex: p,
		topPx: f * s,
		bottomPx: Math.max(0, (o - p) * s)
	};
}
// factory/web/useStoreSelector.js
function H(e, t, n = Je) {
	let r = (0, _.useRef)({
		initialized: !1,
		value: void 0
	}), i = () => {
		let i = t(e.getState());
		return r.current.initialized && n(r.current.value, i) ? r.current.value : (r.current = {
			initialized: !0,
			value: i
		}, i);
	};
	return (0, _.useSyncExternalStore)(e.subscribe, i, i);
}
var Qe = {
	chat: "Frage senden",
	quick: "Job senden",
	mission: "Mission starten"
};
function $e({ lane: e, live: t = !1 } = {}) {
	return t ? "Nachricht senden" : Qe[String(e || "")] || "Mission starten";
}
function et(e, t = "") {
	return e === "chat" ? t ? `${t} antwortet direkt` : "Der Orchestrator antwortet direkt" : e === "quick" ? "Ein einzelner Job" : e === "mission" ? "Startet eine Mission" : "";
}
function tt(e, t) {
	let n = String(e || "").trim(), r = String(t || "").trim();
	return [n, r ? `Kontext: ${r}` : ""].filter(Boolean).join("\n\n");
}
var nt = {
	live: {
		short: "live",
		long: "Verbunden"
	},
	stale: {
		short: "veraltet",
		long: "Veraltet"
	},
	reconnecting: {
		short: "verbinde",
		long: "Verbinde …"
	},
	offline: {
		short: "offline",
		long: "Offline"
	}
};
function rt(e, { short: t = !1 } = {}) {
	let n = String(e || ""), r = nt[n];
	return r ? t ? r.short : r.long : n || (t ? "rufe" : "Unbekannt");
}
function it(e, t = 96) {
	if (!e) return !0;
	let n = Number(e.scrollHeight) - Number(e.scrollTop) - Number(e.clientHeight);
	return !Number.isFinite(n) || n <= t;
}
function at(e, t) {
	let n = Math.max(0, Number(t) || 0);
	return Math.max(0, Number(e) || 0) + n;
}
function ot(e) {
	return String(e || "").toLowerCase().split(/\s+/).map((e) => e.trim()).filter(Boolean);
}
function st(e, t) {
	if (!t || !t.length) return !0;
	let n = String(e || "");
	return t.every((e) => n.includes(e));
}
var ct = "keine abgeschlossenen oder fehlgeschlagenen Jobs";
function lt(e) {
	if (e == null || e === "") return null;
	let t = Number(e);
	return Number.isFinite(t) ? `${Math.round(t * 100)} %` : null;
}
function ut(e) {
	if (!e || typeof e != "object") return {
		text: "Risiko nicht gemessen",
		title: "Der Snapshot liefert für diese Identität keine Risikowerte.",
		measured: !1,
		cvar: null,
		wilsonLower: null,
		samples: 0
	};
	let t = Math.max(1, Number(e.cvarMinSamples) || 37), n = Math.max(0, Number(e.cvarSamples) || 0), r = lt(e.cvar), i = lt(e.wilsonLower), a = r || `zu wenig Messungen (${n}/${t})`, o = i || (String(e.wilsonReason || "") === ct ? "keine Jobs" : "zu wenig Jobs"), s = [
		`CVaR (schlechtester Tail, ${Math.round(Number(e.cvarAlpha || .1) * 100)} %): ${r || e.cvarReason || "zu wenig Messungen"}`,
		`Wilson-Untergrenze: ${i || e.wilsonReason || "zu wenig Jobs"}`,
		`Messungen: ${n} (Mindestmenge ${t})`
	].join("\n");
	return {
		text: `CVaR ${a} · Wilson ${o} · n ${n}`,
		title: s,
		measured: !!(r || i),
		cvar: e.cvar,
		wilsonLower: e.wilsonLower,
		samples: n
	};
}
// node_modules/react/cjs/react-jsx-runtime.production.js
var dt = /* @__PURE__ */ o(((e) => {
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
})), U = (/* @__PURE__ */ o(((e, t) => {
	t.exports = dt();
})))(), ft = [
	{
		id: "warm",
		label: "Warm"
	},
	{
		id: "kante",
		label: "Kante"
	},
	{
		id: "flach",
		label: "Flach"
	},
	{
		id: "signal",
		label: "Signal"
	},
	{
		id: "tinte",
		label: "Tinte"
	},
	{
		id: "moor",
		label: "Moor"
	},
	{
		id: "nacht",
		label: "Nacht"
	}
];
function pt(e) {
	document.documentElement.dataset.variante = e;
	try {
		localStorage.setItem("factory-palette", e);
	} catch {}
}
function mt(e = {}) {
	let t = (e.runningJobs || (e.running ? [{
		id: e.running,
		role: e.runningRole
	}] : [])).map((e) => ({
		...e,
		role: e.role || "gefährte",
		waiting: !1
	})), n = (e.waitingJobs || []).map((e) => ({
		...e,
		role: (e.role || "gefährte") + " (harrt)",
		waiting: !0
	}));
	return [...t, ...n];
}
function ht({ booted: e, children: t }) {
	return e ? t : /* @__PURE__ */ (0, U.jsx)("span", {
		className: "skel",
		role: "status",
		"aria-label": "wird geladen"
	});
}
function gt({ store: e }) {
	let { status: t, routing: n, rpmHist: r, connection: i, booted: a } = H(e, e.selectors.topbar), [o, s] = (0, _.useState)(() => Le()), [c, l] = (0, _.useState)(() => document.documentElement.dataset.variante || "warm");
	(0, _.useEffect)(() => {
		let e = setInterval(() => s(Le()), 1e3);
		return () => clearInterval(e);
	}, []);
	let u = mt(t), d = n?.keys || [], f = d.reduce((e, t) => e + t.rpm, 0), p = Math.max(Number(n?.expectedLimit || 0), Number(n?.rpmLimit || 0) * d.length), m = Math.max(1, ...r.length ? r : [1]), h = r.map((e, t) => `${(t * (128 / Math.max(1, r.length - 1))).toFixed(1)},${(26 - e / m * 22).toFixed(1)}`).join(" "), g = i?.state === "offline" ? "dot dead" : u.length ? "dot live" : "dot";
	return /* @__PURE__ */ (0, U.jsxs)("header", {
		className: "top",
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "brand",
				children: [
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: g,
						id: "dot",
						"aria-hidden": "true"
					}),
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "word",
						children: "FACTORY"
					}),
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "sub",
						title: "Gildenhalle",
						children: "Leitstand"
					})
				]
			}),
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "kpistrip",
				children: [
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "metric",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "k",
							children: "Warteschlange"
						}), /* @__PURE__ */ (0, U.jsx)("span", {
							className: "v",
							id: "m-queue",
							children: /* @__PURE__ */ (0, U.jsx)(ht, {
								booted: a,
								children: t?.queue || 0
							})
						})]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "metric",
						title: a ? `${t?.blockedJobs || 0} blockierte Jobs` : "wird geladen",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "k",
							children: "Blockiert"
						}), /* @__PURE__ */ (0, U.jsx)("span", {
							className: "v sm",
							id: "m-blocked",
							children: /* @__PURE__ */ (0, U.jsx)(ht, {
								booted: a,
								children: t?.blockedMissions || 0
							})
						})]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "metric",
						title: "Offene Entscheidungen und Eskalationen",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "k",
							children: "Entscheidung"
						}), /* @__PURE__ */ (0, U.jsx)("span", {
							className: "v sm",
							id: "m-escalation",
							children: /* @__PURE__ */ (0, U.jsx)(ht, {
								booted: a,
								children: t?.openEscalations || 0
							})
						})]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "metric wide",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "k",
							children: "Im Werk"
						}), /* @__PURE__ */ (0, U.jsx)("span", {
							className: "v sm",
							id: "m-running",
							children: a ? i?.state === "offline" ? "still" : u.length ? u.map((e) => V(e.role)).join(" · ") : "—" : /* @__PURE__ */ (0, U.jsx)("span", {
								className: "skel",
								role: "status",
								"aria-label": "wird geladen"
							})
						})]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "metric",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "k",
							children: "Meldungen"
						}), /* @__PURE__ */ (0, U.jsx)("span", {
							className: "v",
							id: "m-pings",
							children: /* @__PURE__ */ (0, U.jsx)(ht, {
								booted: a,
								children: t?.board?.pings || 0
							})
						})]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "metric rpm",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "k",
							title: `Anfragen je Minute an die gewählten Stimmen (${d.length} Schlüssel)`,
							children: "Anfragen"
						}), /* @__PURE__ */ (0, U.jsxs)("div", {
							className: "rpmrow",
							children: [
								/* @__PURE__ */ (0, U.jsx)("div", {
									className: "bars",
									id: "m-bars",
									children: d.length ? d.map((e) => {
										let t = Math.max(0, Math.min(1, e.rpm / Math.max(1, e.learnedLimit))), n = Math.max(3, Math.round(t * 26)), r = e.cooldownMs ? "cool" : t > .7 ? "warm" : "hot";
										return /* @__PURE__ */ (0, U.jsx)("span", {
											className: `bar ${r}`,
											style: { height: `${n}px` },
											title: e.key
										}, e.key);
									}) : /* @__PURE__ */ (0, U.jsx)("span", {
										className: "k",
										children: "keine Schlüssel"
									})
								}),
								/* @__PURE__ */ (0, U.jsx)("span", {
									className: "v sm num",
									id: "m-rpm",
									title: a ? `live ${f} / erwartet ${p}` : "wird geladen",
									children: /* @__PURE__ */ (0, U.jsxs)(ht, {
										booted: a,
										children: [
											f,
											"/",
											p
										]
									})
								}),
								/* @__PURE__ */ (0, U.jsx)("div", {
									className: "spark",
									children: /* @__PURE__ */ (0, U.jsx)("svg", {
										id: "spark",
										viewBox: "0 0 128 28",
										preserveAspectRatio: "none",
										"aria-hidden": "true",
										children: /* @__PURE__ */ (0, U.jsx)("polyline", { points: h })
									})
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "metric model",
						title: t?.modell || "kein Modell gewählt",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "k",
							title: "Die Stimme, die gerade spricht",
							children: "Stimme"
						}), /* @__PURE__ */ (0, U.jsx)("span", {
							className: "v sm",
							id: "m-model",
							children: /* @__PURE__ */ (0, U.jsx)(ht, {
								booted: a,
								children: t?.modell || "—"
							})
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "clock",
				children: [/* @__PURE__ */ (0, U.jsx)("span", {
					className: "conn-badge",
					id: "conn-state",
					"data-state": i?.state || "reconnecting",
					title: i?.error || "",
					children: rt(i?.state, { short: !0 })
				}), /* @__PURE__ */ (0, U.jsx)("span", {
					id: "clock",
					children: o
				})]
			}),
			/* @__PURE__ */ (0, U.jsx)("select", {
				id: "palette-select",
				className: "ghost",
				"aria-label": "Farbpalette",
				title: "Farbpalette wechseln",
				value: c,
				onChange: (e) => {
					l(e.target.value), pt(e.target.value);
				},
				children: ft.map((e) => /* @__PURE__ */ (0, U.jsx)("option", {
					value: e.id,
					children: e.label
				}, e.id))
			}),
			/* @__PURE__ */ (0, U.jsx)("button", {
				className: "ghost rel",
				id: "release-open",
				type: "button",
				onClick: () => {
					e.openLatestRelease("release-open").catch((t) => e.showToast("Freigaben nicht lesbar: " + t.message));
				},
				children: "Freigaben"
			})
		]
	});
}
// factory/ui/characters.js
var _t = {
	orchestrator: "SH",
	"department-manager": "AO"
};
function vt(e, t = null) {
	let n = String(e || ""), r = n.replace(/[^a-z0-9]/gi, "");
	return {
		role: n,
		name: V(n),
		glyph: _t[n] || (r.slice(0, 2) || "??").toUpperCase(),
		accent: Oe(n),
		portrait: t ? Ee(t) : De(n)
	};
}
function yt(e) {
	return ye[B[we(e)]]?.archetype || "";
}
// factory/ui/agent-icons.js
var bt = Object.freeze({
	orchestrator: [
		"M3 13c2.5-5 6-5 9 0 3-5 6.5-5 9 0",
		"M12 7v10",
		"M8 20h8"
	],
	main: [
		"M4 20l6-6",
		"M10 4h9v6h-9z",
		"M4 14l6 6"
	],
	editor: ["M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", "M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"],
	"evil-twin": [
		"M6 10c-1-4 2-6 5-3M18 10c1-4-2-6-5-3",
		"M9 14h.01M15 14h.01",
		"M9 18c2 1.5 4 1.5 6 0"
	],
	crosscheck: [
		"M12 3c3.5 0 6 4 6 9s-2.5 9-6 9-6-4-6-9 2.5-9 6-9z",
		"M12 3v18",
		"M9 8l2 2"
	],
	"department-manager": [
		"M12 4v14",
		"M4 8h16",
		"M4 8l-2 5h4z",
		"M20 8l-2 5h4z",
		"M8 20h8"
	],
	"team-lead": ["M4 9h9l5-3v12l-5-3H4z", "M7 9v6"],
	thinker: ["M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z", "M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"],
	atomizer: ["M9 3h6M10 3v5l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3", "M8 16h8"],
	"static-analyst": ["M3 6h7v12H3zM14 6h7v12h-7z", "M10 12h4"],
	"test-agent": [
		"M9 4h6v5H9z",
		"M12 9v5",
		"M8 18h8",
		"M6 14l3 4M18 14l-3 4"
	],
	"code-searcher": ["M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12z", "M15 15l6 6"],
	"code-researcher": [
		"M4 6c3-2 5-2 8 0 3-2 5-2 8 0v12c-3-2-5-2-8 0-3-2-5-2-8 0z",
		"M12 6v12",
		"M7 10h2M15 10h2"
	],
	basher: ["M3 17h12v3H3zM6 17v-4h10v4", "M8 7h8l2 6H6z"],
	compress: ["M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"],
	distill: ["M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z", "M9 15c1 2 5 2 6 0"],
	"export-mapper": [
		"M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z",
		"M15 9l-2 5-5 2 2-5z",
		"M12 2v2M12 20v2M2 12h2M20 12h2"
	],
	"file-picker": [
		"M8 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
		"M11 11l8 8",
		"M17 19l2-2M15 17l2-2"
	],
	"function-mapper": [
		"M4 18c4-10 8 2 12-8",
		"M4 18m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
		"M16 10m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
		"M18 4l3 3"
	],
	gate: [
		"M5 21V10a7 7 0 0 1 14 0v11",
		"M9 21v-9a3 3 0 0 1 6 0v9",
		"M3 21h18"
	],
	harden: ["M12 3l7 3v6c0 5-3 8-7 9-4-1-7-4-7-9V6z", "M9 12l2 2 4-4"],
	harvest: ["M12 21V9", "M12 13c-4 0-6-2-6-6 4 0 6 2 6 6zM12 13c4 0 6-2 6-6-4 0-6 2-6 6z"],
	kontext: ["M6 4h10a2 2 0 0 1 2 2v14H7a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2z", "M8 8h6M8 12h6M8 16h4"],
	"post-commit": [
		"M7 3h10M7 21h10",
		"M8 3c0 7 8 5 8 9s-8 2-8 9",
		"M16 3c0 7-8 5-8 9s8 2 8 9"
	],
	preflight: [
		"M20 4c-8 0-13 4-13 10v6",
		"M7 14c4-4 8-5 13-5",
		"M7 20c0-3 2-5 5-6"
	],
	publish: [
		"M4 12h6l8-5v10l-8-5H4z",
		"M10 12v6",
		"M18 9v6"
	],
	reason: ["M6 3h12l-1 6a5 5 0 0 1-10 0z", "M12 14v4M8 21h8"],
	"red-team": ["M3 7c4-3 6 0 9 0s5-3 9 0c-1 7-4 11-9 13-5-2-8-6-9-13z", "M8 11l2 1M16 11l-2 1"],
	synthesize: [
		"M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
		"M16 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
		"M10 10l4 4",
		"M17 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"
	],
	runner: ["M3 7h18v11H3z", "M3 7l9 6 9-6"],
	"git-scout": [
		"M5 3v9a4 4 0 0 0 4 4h2",
		"M15 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
		"M18 20l3 3"
	],
	"git-rebaser": [
		"M4 6h9M4 18h6",
		"M10 6l4 4-4 4",
		"M13 18h7M17 15l3 3-3 3"
	],
	"git-conflict-thinker": [
		"M4 5h6M4 19h6M12 12h8",
		"M9 8l3 4-3 4",
		"M17 9l3 3-3 3"
	],
	"git-integrator": [
		"M5 3v18",
		"M19 3v5a7 7 0 0 1-7 7H5",
		"M19 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
		"M6 15l4 3-4 3z"
	]
}), xt = Object.freeze(["M12 2l8 5v10l-8 5-8-5V7z", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"]);
Object.freeze(Object.keys(bt));
function St(e) {
	let t = we(e), n = bt[t] || xt;
	return {
		id: bt[t] ? t : "unknown",
		paths: n,
		fallback: !bt[t]
	};
}
// factory/ui/agent-visuals.js
var Ct = Object.freeze(/* @__PURE__ */ "shinon.vannon.lhytaria.lillith.jenova.department-manager.team-lead.thinker.atomizer.static-analyst.test-agent.code-searcher.code-researcher.basher.compress.distill.export-mapper.file-picker.function-mapper.gate.harden.harvest.kontext.post-commit.preflight.publish.reason.red-team.synthesize.runner".split("."));
function wt(e) {
	let t = String(e || "");
	return Ct.includes(t) ? Ee(t) : null;
}
var Tt = Object.freeze([
	"auto",
	"portrait",
	"icon"
]), Et = new Set(Tt);
function Dt(e, t = null, n = "auto") {
	let r = Et.has(String(n)) ? String(n) : "auto", i = vt(e, t), a = String(Te(e)), o = String(t || a), s = o === a && Ct.includes(o), c = r === "icon" || !s ? null : Ee(o);
	return {
		role: i.role,
		name: i.name,
		glyph: i.glyph,
		accent: i.accent,
		variant: r,
		pool: o,
		face: c,
		icon: St(e)
	};
}
// factory/web/GuildPanel.jsx
function Ot(e, t = 78) {
	let n = String(e || "").replace(/\s+/g, " ").trim();
	return n.length > t ? `${n.slice(0, t - 1)}…` : n;
}
function kt(e) {
	return (e?.skills || []).map((e) => e?.name).filter(Boolean).join(", ");
}
function At({ store: e, actorId: t }) {
	let n = H(e, (e) => e.relationByActor?.[t] || null), r = H(e, (e) => !!e.relationLoading?.[t]), i = H(e, (e) => e.relationError?.[t] || "");
	if ((0, _.useEffect)(() => {
		t && e.loadRelation?.(t);
	}, [t, e]), i) return /* @__PURE__ */ (0, U.jsx)("small", {
		className: "sb-guild-relation is-bad",
		children: "Fokus nicht lesbar"
	});
	if (!n) return r ? /* @__PURE__ */ (0, U.jsx)("small", {
		className: "sb-guild-relation",
		children: "Fokus lädt…"
	}) : null;
	let a = n.state;
	if (!a) return null;
	let o = [`Fokus ${Math.round(Number(a.focus || 0) * 10)}/10`];
	Number(a.markers || 0) > 0 && o.push(`${Number(a.markers)} Marker`);
	let s = n.rivalry;
	return s && o.push(`Rivale ${s.rivalName} ${s.wins}:${s.losses}`), /* @__PURE__ */ (0, U.jsx)("small", {
		className: "sb-guild-relation",
		title: [`Schwelle ${Math.round(Number(a.threshold || 0) * 100)}%`, s ? `Rivalität: ${s.rounds} Runden, ${s.wins} Siege, ${s.losses} Niederlagen` : ""].filter(Boolean).join("\n"),
		children: o.join(" · ")
	});
}
function jt({ store: e, entry: t, pinnedId: n, saving: r }) {
	let i = n === t.id, a = r === t.role;
	return /* @__PURE__ */ (0, U.jsx)("button", {
		type: "button",
		className: "sb-guild-pin" + (i ? " is-pinned" : ""),
		"aria-pressed": i,
		disabled: a,
		title: i ? `Rolle ${t.role} wieder der Automatik überlassen` : `Rolle ${t.role} auf ${t.name} pinnen`,
		onClick: (n) => {
			n.stopPropagation(), e.setGuildPin?.({
				role: t.role,
				identityId: i ? null : t.id
			});
		},
		children: a ? "…" : i ? "Auto" : "Pin"
	});
}
function Mt({ store: e }) {
	let t = H(e, (e) => e.guild), n = H(e, (e) => !!e.guildLoading), r = H(e, (e) => e.guildError || ""), i = H(e, (e) => e.guildSaving || null), a = t?.identities || [], o = t?.team || [], s = t?.selection?.pins || {}, c = Number(t?.teamSize) || 12, l = (0, _.useMemo)(() => Ne(a.map((e) => ({
		id: e.id,
		role: e.role,
		seat: e.seat
	}))), [a]), u = (e) => wt(l.get(e) || "runner"), d = (0, _.useMemo)(() => {
		let e = new Set(o.map((e) => e.id));
		for (let t of Object.values(s)) t && e.add(t);
		return [...e].slice(0, 12);
	}, [o, s]), f = /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "sb-head",
		children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "GILDE" }), /* @__PURE__ */ (0, U.jsx)("span", {
			className: "sb-guild-count",
			children: t ? `Pool ${a.length} · Team ${o.length}/${c}` : r ? "nicht lesbar" : "wird geladen"
		})]
	});
	return r ? /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "sb-section sb-guild",
		children: [f, /* @__PURE__ */ (0, U.jsxs)("p", {
			className: "sb-guild-empty",
			children: [
				"Gilde nicht lesbar: ",
				Ot(r, 120),
				" ",
				/* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "sb-guild-pin",
					onClick: () => e.loadGuild?.(),
					children: "Erneut laden"
				})
			]
		})]
	}) : !t || n && !a.length ? /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "sb-section sb-guild",
		children: [f, /* @__PURE__ */ (0, U.jsx)("p", {
			className: "sb-guild-empty",
			children: "Gilde lädt …"
		})]
	}) : a.length ? /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "sb-section sb-guild",
		children: [
			f,
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "sb-guild-team",
				"aria-label": "Gilden-Team",
				children: [o.map((t) => {
					let n = s[t.role] || null;
					return /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "sb-guild-member" + (n === t.id ? " is-pinned" : ""),
						title: [
							`${t.name} · ${t.roleLabel || t.role}`,
							`XP ${t.xp} · Level ${t.level}`,
							`Router ${t.router?.valid || 0}/${t.router?.attempts || 0}`,
							kt(t) ? `Skills: ${kt(t)}` : "",
							t.latest?.status || t.idle || ""
						].filter(Boolean).join("\n"),
						children: [
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: "sb-guild-face",
								children: u(t.id) ? /* @__PURE__ */ (0, U.jsx)("img", {
									src: u(t.id),
									alt: "",
									width: 17,
									height: 17,
									loading: "lazy",
									decoding: "async"
								}) : /* @__PURE__ */ (0, U.jsx)("span", {
									"aria-hidden": "true",
									children: String(t.name || "?").slice(0, 1)
								})
							}),
							/* @__PURE__ */ (0, U.jsxs)("span", {
								className: "sb-guild-copy",
								children: [/* @__PURE__ */ (0, U.jsx)("b", { children: t.name }), /* @__PURE__ */ (0, U.jsxs)("small", { children: [
									Ot(t.roleLabel || t.role, 22),
									" · Lv ",
									t.level
								] })]
							}),
							/* @__PURE__ */ (0, U.jsxs)("span", {
								className: "sb-guild-actions",
								children: [/* @__PURE__ */ (0, U.jsxs)("span", {
									className: "sb-guild-xp",
									children: [t.xp, " EP"]
								}), /* @__PURE__ */ (0, U.jsx)(jt, {
									store: e,
									entry: t,
									pinnedId: n,
									saving: i
								})]
							}),
							/* @__PURE__ */ (0, U.jsx)(At, {
								store: e,
								actorId: t.id
							})
						]
					}, t.id);
				}), o.length ? null : /* @__PURE__ */ (0, U.jsx)("p", {
					className: "sb-guild-empty",
					children: "Noch keine Team-Slots. Der Pool wächst, sobald Modelle ausgewählt sind."
				})]
			}),
			/* @__PURE__ */ (0, U.jsxs)("details", {
				className: "sb-guild-pool",
				children: [/* @__PURE__ */ (0, U.jsxs)("summary", { children: ["Pool · ", a.length] }), /* @__PURE__ */ (0, U.jsx)("div", {
					className: "sb-guild-list",
					children: a.map((t) => {
						let n = s[t.role] || null, r = n && n !== t.id ? a.find((e) => e.id === n)?.name || "andere Persona" : "";
						return /* @__PURE__ */ (0, U.jsxs)("div", {
							className: "sb-guild-row" + (t.team ? " is-team" : "") + (n === t.id ? " is-pinned" : ""),
							title: [
								`${t.provider}/${t.model}`,
								`Rolle ${t.roleLabel || t.role} · Ton ${t.toneLabel || t.tone}`,
								`XP ${t.xp} · Router ${t.router?.valid || 0}/${t.router?.attempts || 0}`,
								`${t.stats?.completed || 0} sauber · ${t.stats?.jobs || 0} Aufträge`,
								r ? `Rolle ${t.role} ist auf ${r} gepinnt` : "",
								kt(t) ? `Skills: ${kt(t)}` : "",
								t.latest?.stage || t.stage || ""
							].filter(Boolean).join("\n"),
							children: [
								/* @__PURE__ */ (0, U.jsx)("span", {
									className: "sb-guild-face",
									children: u(t.id) ? /* @__PURE__ */ (0, U.jsx)("img", {
										src: u(t.id),
										alt: "",
										width: 17,
										height: 17,
										loading: "lazy",
										decoding: "async"
									}) : /* @__PURE__ */ (0, U.jsx)("span", {
										"aria-hidden": "true",
										children: String(t.name || "?").slice(0, 1)
									})
								}),
								/* @__PURE__ */ (0, U.jsxs)("span", {
									className: "sb-guild-copy",
									children: [/* @__PURE__ */ (0, U.jsx)("b", { children: t.name }), /* @__PURE__ */ (0, U.jsx)("small", { children: Ot((t.roleLabel || t.role) + " · " + t.provider + " / " + t.model, 34) })]
								}),
								/* @__PURE__ */ (0, U.jsxs)("span", {
									className: "sb-guild-actions",
									children: [/* @__PURE__ */ (0, U.jsx)("span", {
										className: "sb-guild-state",
										children: t.team ? "Team" : `Lv ${t.level}`
									}), /* @__PURE__ */ (0, U.jsx)(jt, {
										store: e,
										entry: t,
										pinnedId: n,
										saving: i
									})]
								}),
								d.includes(t.id) ? /* @__PURE__ */ (0, U.jsx)(At, {
									store: e,
									actorId: t.id
								}) : null
							]
						}, t.id);
					})
				})]
			})
		]
	}) : /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "sb-section sb-guild",
		children: [f, /* @__PURE__ */ (0, U.jsx)("p", {
			className: "sb-guild-empty",
			children: "Kein Modell im Pool. Unter „Modelle“ auswählen, dann bekommt jedes Modell/Provider-Paar seine Identität."
		})]
	});
}
// factory/web/WorkspaceAdd.jsx
var Nt = () => {
	try {
		return globalThis.localStorage;
	} catch {
		return null;
	}
};
function Pt(e) {
	let t = String(e || "").split(/[\\/]/).filter(Boolean);
	return t.length ? t[t.length - 1] : "";
}
function Ft(e) {
	return String(e || "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
}
function It(e, t) {
	let n = String(e || "");
	return n.includes("\\") ? `${n.replace(/[\\/]+$/, "")}\\${t}` : `${n.replace(/\/+$/, "")}/${t}`;
}
function Lt({ store: e, open: t, initialPath: n = "", initialName: r = "", notice: i = "", onClose: a }) {
	let [o, s] = (0, _.useState)("pick"), [c, l] = (0, _.useState)(""), [u, d] = (0, _.useState)({
		path: "",
		parent: null,
		entries: [],
		total: 0,
		truncated: !1
	}), [f, p] = (0, _.useState)(""), [m, h] = (0, _.useState)(""), [g, v] = (0, _.useState)(!1), [y, b] = (0, _.useState)(!0), [E, D] = (0, _.useState)(!1), [O, k] = (0, _.useState)(!1), [A, j] = (0, _.useState)("");
	(0, _.useEffect)(() => {
		if (!t) return;
		let e = (e) => {
			e.key === "Escape" && (e.preventDefault(), e.stopPropagation(), a?.());
		};
		return document.addEventListener("keydown", e, !0), () => document.removeEventListener("keydown", e, !0);
	}, [t, a]);
	let [M, ee] = (0, _.useState)(""), te = (0, _.useRef)(null), N = (0, _.useRef)(null), P = (0, _.useRef)(null), F = (0, _.useRef)(0), ne = async (t = "") => {
		let n = ++F.current;
		k(!0), j("");
		try {
			let r = await e.browseWorkspace(t);
			if (n !== F.current) return;
			d(r), l(r.path || ""), S(Nt(), r.path || "");
		} catch (e) {
			if (n !== F.current) return;
			j(e.message || "Ordner konnte nicht gelesen werden"), l(u.path || "");
		} finally {
			n === F.current && k(!1);
		}
	}, re = async (t, { fromMemory: n = !1 } = {}) => {
		let r = ++F.current;
		k(!0), j("");
		try {
			let n = await e.browseWorkspace(t);
			if (r !== F.current) return;
			d(n), l(n.path || ""), S(Nt(), n.path || "");
		} catch (i) {
			if (r !== F.current) return;
			if (!n) {
				j(i.message || "Ordner konnte nicht gelesen werden"), l(u.path || "");
				return;
			}
			let a = w({
				remembered: t,
				failed: !0
			});
			ee(a.notice);
			try {
				let t = await e.browseWorkspace(a.path);
				if (r !== F.current) return;
				d(t), l(t.path || "");
			} catch (e) {
				if (r !== F.current) return;
				j(e.message || "Ordner konnte nicht gelesen werden");
			}
		} finally {
			r === F.current && k(!1);
		}
	};
	if ((0, _.useEffect)(() => {
		if (!t) return;
		s("pick"), p(""), b(!0), D(!1), j(""), ee(""), k(!1), h(Ft(r) || ""), v(!1);
		let e = x(Nt()), i = C({
			seed: n,
			remembered: e
		});
		l(i);
		let a = document.activeElement;
		return re(i, { fromMemory: !n && !!e }), requestAnimationFrame(() => te.current?.focus?.()), () => {
			F.current += 1, a?.focus?.();
		};
	}, [t]), !t) return null;
	let ie = () => {
		u.path && (p(u.path), S(Nt(), u.path), h((e) => g && e.trim() ? e : Ft(Pt(u.path))), s("confirm"), requestAnimationFrame(() => N.current?.focus?.()));
	}, ae = (e) => {
		if (e.key !== "Tab") return;
		let t = [...P.current?.querySelectorAll("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]") || []].filter((e) => e.offsetParent !== null);
		if (!t.length) return;
		let n = t[0], r = t[t.length - 1];
		e.shiftKey && document.activeElement === n ? (e.preventDefault(), r.focus()) : !e.shiftKey && document.activeElement === r && (e.preventDefault(), n.focus());
	}, I = (e = null) => {
		let t = String(e ?? te.current?.value ?? c ?? "").trim();
		t && t !== u.path && ne(t);
	};
	return /* @__PURE__ */ (0, U.jsx)("div", {
		className: "workspace-overlay",
		id: "workspace-add",
		role: "dialog",
		"aria-modal": "true",
		"aria-labelledby": "workspace-add-title",
		onMouseDown: (e) => {
			T({
				kind: "press",
				onBackdrop: e.target.id === "workspace-add"
			}) === "close" && a?.();
		},
		onKeyDown: ae,
		children: /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "workspace-window",
			ref: P,
			children: [/* @__PURE__ */ (0, U.jsxs)("header", { children: [/* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("span", {
				className: "label",
				children: "Workspace-Registry"
			}), /* @__PURE__ */ (0, U.jsx)("h2", {
				id: "workspace-add-title",
				children: o === "pick" ? "Ordner auswählen" : "Workspace bestätigen"
			})] }), /* @__PURE__ */ (0, U.jsx)("button", {
				className: "ghost",
				type: "button",
				onClick: () => a?.(),
				"aria-label": "Workspace-Dialog schließen",
				children: "esc"
			})] }), o === "pick" ? /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "workspace-body",
				children: [
					/* @__PURE__ */ (0, U.jsx)("p", {
						className: "workspace-hint",
						children: "Wähle einen Ordner im serverseitigen Baum dieses Rechners. Der Pfad wird erst nach der Bestätigung registriert; bestehende Rechte und Schreibgrenzen bleiben unverändert."
					}),
					i || M ? /* @__PURE__ */ (0, U.jsx)("p", {
						className: "workspace-notice",
						role: "status",
						children: i || M
					}) : null,
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "workspace-pathrow",
						children: [/* @__PURE__ */ (0, U.jsx)("input", {
							ref: te,
							id: "workspace-path",
							"aria-label": "Ordnerpfad",
							value: c,
							onChange: (e) => l(e.target.value),
							onKeyDown: (e) => {
								e.key === "Enter" && I(e.currentTarget.value);
							},
							placeholder: "Absoluter Pfad, z. B. C:\\\\Projekte\\\\Mein-Projekt",
							spellCheck: "false",
							autoComplete: "off"
						}), /* @__PURE__ */ (0, U.jsx)("button", {
							className: "ghost",
							type: "button",
							onClick: () => I(),
							disabled: O,
							children: "Öffnen"
						})]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "workspace-crumbs",
						children: [/* @__PURE__ */ (0, U.jsx)("button", {
							className: "ghost",
							type: "button",
							disabled: O || !u.parent,
							onClick: () => ne(u.parent),
							children: "↑ übergeordnet"
						}), /* @__PURE__ */ (0, U.jsx)("span", {
							className: "workspace-current",
							title: u.path,
							children: u.path || "—"
						})]
					}),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "workspace-dirlist",
						"aria-label": "Unterordner",
						children: u.entries.length ? u.entries.map((e) => /* @__PURE__ */ (0, U.jsxs)("button", {
							type: "button",
							className: "workspace-dir",
							disabled: O,
							onClick: () => ne(It(u.path, e)),
							title: e,
							children: [/* @__PURE__ */ (0, U.jsx)("span", {
								"aria-hidden": "true",
								children: "▸"
							}), /* @__PURE__ */ (0, U.jsx)("span", { children: e })]
						}, e)) : /* @__PURE__ */ (0, U.jsx)("div", {
							className: "workspace-empty",
							children: O ? "Lese Ordner …" : "Keine Unterordner"
						})
					}),
					u.truncated ? /* @__PURE__ */ (0, U.jsxs)("p", {
						className: "workspace-hint",
						children: [
							"Nur die ersten ",
							u.entries.length,
							" von ",
							u.total,
							" Ordnern werden angezeigt."
						]
					}) : null,
					A ? /* @__PURE__ */ (0, U.jsx)("p", {
						className: "workspace-error",
						role: "alert",
						children: A
					}) : null,
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "workspace-actions",
						children: [/* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							className: "ghost",
							onClick: () => a?.(),
							children: "Abbrechen"
						}), /* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							className: "primary",
							disabled: O || !u.path,
							onClick: ie,
							children: "Diesen Ordner wählen"
						})]
					})
				]
			}) : /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "workspace-body",
				children: [
					/* @__PURE__ */ (0, U.jsx)("p", {
						className: "workspace-hint",
						children: "Der Ordner wird als erlaubter Workspace registriert. Der Pfad ist danach serverseitig gebunden; die Auswahl in der Sidebar zeigt nur Name und Modus."
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "workspace-review",
						id: "workspace-review",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "workspace-review-label",
							children: "Ordner"
						}), /* @__PURE__ */ (0, U.jsx)("code", { children: f })]
					}),
					/* @__PURE__ */ (0, U.jsxs)("label", {
						className: "workspace-field",
						htmlFor: "workspace-name",
						children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Projekt / Label" }), /* @__PURE__ */ (0, U.jsx)("input", {
							ref: N,
							id: "workspace-name",
							value: m,
							onChange: (e) => {
								v(!0), h(Ft(e.target.value));
							},
							maxLength: 64,
							placeholder: "z. B. Mein-Projekt",
							autoComplete: "off"
						})]
					}),
					/* @__PURE__ */ (0, U.jsxs)("label", {
						className: "workspace-check",
						children: [/* @__PURE__ */ (0, U.jsx)("input", {
							type: "checkbox",
							checked: y,
							onChange: (e) => {
								b(e.target.checked), e.target.checked && D(!1);
							}
						}), /* @__PURE__ */ (0, U.jsx)("span", { children: "Nur lesen (empfohlen)" })]
					}),
					y ? null : /* @__PURE__ */ (0, U.jsxs)("label", {
						className: "workspace-check workspace-write",
						children: [/* @__PURE__ */ (0, U.jsx)("input", {
							type: "checkbox",
							checked: E,
							onChange: (e) => D(e.target.checked)
						}), /* @__PURE__ */ (0, U.jsx)("span", { children: "Ich bestätige Schreibzugriff auf diesen Ordner. Agenten dürfen dort nur mit der Rollen- und Freigabeprüfung schreiben." })]
					}),
					A ? /* @__PURE__ */ (0, U.jsx)("p", {
						className: "workspace-error",
						role: "alert",
						children: A
					}) : null,
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "workspace-actions",
						children: [/* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							className: "ghost",
							onClick: () => s("pick"),
							children: "Zurück"
						}), /* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							className: "primary",
							disabled: O || !m.trim() || !y && !E,
							onClick: async () => {
								if (!O && f) {
									if (!m.trim()) j("Workspace-Name fehlt");
									else if (!y && !E) j("Schreibzugriff ist nicht bestaetigt");
									else {
										k(!0), j("");
										try {
											await e.registerWorkspace({
												name: m.trim(),
												path: f,
												readOnly: y,
												confirmWritable: E
											}), a?.();
										} catch (e) {
											j(e.message || "Workspace konnte nicht registriert werden");
										} finally {
											k(!1);
										}
									}
								}
							},
							children: O ? "Registriere …" : "Workspace registrieren"
						})]
					})
				]
			})]
		})
	});
}
// factory/web/DeleteDialog.jsx
function Rt({ open: e, title: t = "Wirklich löschen?", text: n = "", checkboxLabel: r = "", confirmLabel: i = "Löschen", onCancel: a, onConfirm: o }) {
	let [s, c] = (0, _.useState)(!1), l = (0, _.useRef)(null);
	return (0, _.useEffect)(() => {
		e && (c(!1), l.current?.focus());
	}, [e]), e ? /* @__PURE__ */ (0, U.jsx)("div", {
		className: "dialog-backdrop",
		role: "presentation",
		onClick: a,
		children: /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "dialog",
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "delete-dialog-title",
			onClick: (e) => e.stopPropagation(),
			children: [
				/* @__PURE__ */ (0, U.jsx)("h2", {
					id: "delete-dialog-title",
					children: t
				}),
				n ? /* @__PURE__ */ (0, U.jsx)("p", { children: n }) : null,
				r ? /* @__PURE__ */ (0, U.jsxs)("label", {
					className: "dialog-check",
					children: [/* @__PURE__ */ (0, U.jsx)("input", {
						type: "checkbox",
						checked: s,
						onChange: (e) => c(e.target.checked)
					}), /* @__PURE__ */ (0, U.jsx)("span", { children: r })]
				}) : null,
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "dialog-actions",
					children: [/* @__PURE__ */ (0, U.jsx)("button", {
						type: "button",
						className: "ghost",
						onClick: a,
						children: "Abbrechen"
					}), /* @__PURE__ */ (0, U.jsx)("button", {
						type: "button",
						className: "primary is-danger",
						ref: l,
						onClick: () => o({ removeWorktree: s }),
						children: i
					})]
				})
			]
		})
	}) : null;
}
// factory/web/usePendingDelete.jsx
function zt(e) {
	let [t, n] = (0, _.useState)(null);
	return {
		askWorkspace: (e) => n({
			kind: "workspace",
			id: e.id,
			text: `Workspace „${e.label || e.id}“ aus der Registry entfernen?`,
			checkboxLabel: `Ordner „${e.folder || e.label || e.id}“ lokal mitlöschen — endgültig, kein Papierkorb.`
		}),
		askSession: (e) => n({
			kind: "session",
			id: e.id,
			text: `Session „${e.name || e.id}“ endgueltig loeschen? Verlauf, Notizen und Auftraege werden entfernt. Workspace und Projektdateien bleiben unberuehrt.`
		}),
		dialog: /* @__PURE__ */ (0, U.jsx)(Rt, {
			open: !!t,
			title: "Wirklich löschen?",
			text: t?.text || "",
			checkboxLabel: t?.checkboxLabel || "",
			onCancel: () => n(null),
			onConfirm: async ({ removeWorktree: r = !1 } = {}) => {
				let i = t;
				n(null), i && (i.kind === "workspace" ? await e.removeWorkspace(i.id, {
					confirm: !0,
					deleteTree: r === !0
				}) : await e.deleteArchivedSession(i.id, { confirm: !0 }));
			}
		})
	};
}
// factory/web/WorkspaceSidebar.jsx
function Bt(e) {
	let t = e.dataTransfer;
	if (!t) return "";
	let n = String(t.getData?.("text/uri-list") || "").split(/\r?\n/).find((e) => e.trim().startsWith("file:"));
	if (n) try {
		let e = new URL(n.trim()), t = decodeURIComponent(e.pathname || "");
		return /^\/[A-Za-z]:\//.test(t) && (t = t.slice(1)), e.host && (t = `//${e.host}${t}`), t;
	} catch {}
	let r = String(t.getData?.("text/plain") || "").trim();
	return /^(?:[A-Za-z]:[\\/]|\/)/.test(r) ? r : "";
}
function W(e) {
	let t = e.dataTransfer;
	if (!t) return "";
	let n = t.items?.[0];
	return String(n?.webkitGetAsEntry?.()?.name || t.files?.[0]?.name || "");
}
function Vt() {
	return /* @__PURE__ */ (0, U.jsx)("svg", {
		width: "14",
		height: "14",
		viewBox: "0 0 16 16",
		fill: "none",
		"aria-hidden": "true",
		children: /* @__PURE__ */ (0, U.jsx)("path", {
			d: "M1.8 4.2A1.4 1.4 0 0 1 3.2 2.8h3l1.3 1.4h5.3a1.4 1.4 0 0 1 1.4 1.4v6.2a1.4 1.4 0 0 1-1.4 1.4H3.2a1.4 1.4 0 0 1-1.4-1.4V4.2Z",
			stroke: "currentColor",
			strokeWidth: "1.35",
			strokeLinejoin: "round"
		})
	});
}
function Ht() {
	return /* @__PURE__ */ (0, U.jsxs)("svg", {
		width: "14",
		height: "14",
		viewBox: "0 0 16 16",
		fill: "none",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, U.jsx)("circle", {
			cx: "8",
			cy: "8",
			r: "5.5",
			stroke: "currentColor",
			strokeWidth: "1.35"
		}), /* @__PURE__ */ (0, U.jsx)("path", {
			d: "M8 5v3l2 1.2",
			stroke: "currentColor",
			strokeWidth: "1.35",
			strokeLinecap: "round",
			strokeLinejoin: "round"
		})]
	});
}
function Ut({ store: e }) {
	let { sessions: t, jobs: n, workspaces: r, selectedSessionId: i, selectedWorkspace: a, projectLabel: o, connection: s, qualityTier: c } = H(e, (e) => ({
		sessions: e.sessions || [],
		jobs: e.status?.jobs || [],
		workspaces: e.workspaces || [],
		selectedSessionId: e.selectedSessionId || "",
		selectedWorkspace: e.selectedWorkspace || "",
		projectLabel: e.projectLabel || "",
		connection: e.connection || { state: "reconnecting" },
		qualityTier: e.qualityTier || "full"
	})), l = (0, _.useMemo)(() => t.filter((e) => e.state === "active"), [t]), u = (0, _.useMemo)(() => t.filter((e) => e.state !== "active"), [t]), d = (0, _.useMemo)(() => {
		let e = r.map((e) => ({
			key: `ws:${e.id}`,
			ws: e,
			label: e.label || e.id,
			sessions: l.filter((t) => t.workspace === e.id)
		})), t = l.filter((e) => !e.workspace || !r.some((t) => t.id === e.workspace));
		return (t.length || !e.length) && e.push({
			key: "ws:standard",
			ws: null,
			label: o || "Standard /project",
			sessions: t
		}), e;
	}, [
		r,
		l,
		o
	]), [f, p] = (0, _.useState)(!1), [m, h] = (0, _.useState)(!1), [g, v] = (0, _.useState)({
		path: "",
		name: "",
		notice: ""
	}), y = zt(e);
	(0, _.useEffect)(() => {
		if (!a || !r.length) return;
		let t = r.find((e) => e.id === a);
		t && t.available !== !1 || e.setState({
			selectedWorkspace: "",
			projectLabel: ""
		});
	}, [
		r,
		a,
		e
	]);
	let b = (e = {}) => {
		v({
			path: e.path || "",
			name: e.name || "",
			notice: e.notice || ""
		}), h(!0);
	}, x = (e) => {
		e.preventDefault(), p(!1);
		let t = Bt(e), n = W(e);
		b({
			path: t,
			name: n,
			notice: t ? "Ordner erkannt. Prüfe Pfad und Modus und bestätige die Registrierung." : "Der Browser verrät beim Ziehen keinen absoluten Pfad. Wähle den Ordner im Baum; der Name ist bereits eingetragen."
		});
	}, S = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Set();
		for (let t of n) t.sessionId && (t.state === "running" || t.state === "waiting" || t.state === "queued") && e.add(t.sessionId);
		return e;
	}, [n]), C = (t) => {
		let n = t.id === i, r = S.has(t.id), a = Number(t.jobs || 0);
		return /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "sb-item sb-session" + (n ? " is-active" : "") + (r ? " is-live" : ""),
			children: [/* @__PURE__ */ (0, U.jsxs)("button", {
				type: "button",
				className: "sb-main",
				onClick: () => e.selectSession(t.id),
				title: `${t.name}${t.project ? " · " + t.project : ""}`,
				"aria-current": n ? "true" : void 0,
				children: [
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "sb-icon",
						children: /* @__PURE__ */ (0, U.jsx)(Ht, {})
					}),
					/* @__PURE__ */ (0, U.jsxs)("span", {
						className: "sb-text",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "sb-title",
							children: t.name
						}), /* @__PURE__ */ (0, U.jsx)("span", {
							className: "sb-sub",
							children: a === 1 ? "1 Auftrag" : `${a} Aufträge`
						})]
					}),
					r ? /* @__PURE__ */ (0, U.jsxs)("span", {
						className: "sb-bars",
						"aria-hidden": "true",
						children: [
							/* @__PURE__ */ (0, U.jsx)("i", {}),
							/* @__PURE__ */ (0, U.jsx)("i", {}),
							/* @__PURE__ */ (0, U.jsx)("i", {})
						]
					}) : null
				]
			}), /* @__PURE__ */ (0, U.jsxs)("span", {
				className: "sb-session-actions",
				children: [/* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "sb-act",
					title: `Session archivieren (${t.retentionDays || 30} Tage wiederherstellbar)`,
					"aria-label": `${t.name} archivieren`,
					onClick: (n) => {
						n.stopPropagation(), e.archiveActiveSession(t.id);
					},
					children: "⌄"
				}), /* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "sb-act is-danger",
					title: "Session endgültig löschen (Workspace bleibt)",
					"aria-label": `${t.name} endgültig löschen`,
					onClick: (e) => {
						e.stopPropagation(), y.askSession(t);
					},
					children: "×"
				})]
			})]
		}, t.id);
	}, w = async (t) => {
		e.setState({ selectedWorkspace: t?.id || "" });
		let n = t ? t.label || t.id : "Chat", r = (/* @__PURE__ */ new Date()).toLocaleTimeString("de-DE", {
			hour: "2-digit",
			minute: "2-digit"
		});
		await e.createSession({ name: `${n} ${r}` });
	}, T = (n) => {
		if (!n.disabled) {
			if (n.kind === "workspace") {
				e.setState({ selectedWorkspace: n.id });
				let r = t.find((e) => e.workspace === n.id && e.state === "active");
				r && e.selectSession(r.id);
			} else if (n.kind === "project") {
				e.setState({
					projectLabel: n.id,
					selectedWorkspace: ""
				});
				let r = t.find((e) => String(e.project || "").trim().toLowerCase() === n.id.toLowerCase() && e.state === "active");
				r && e.selectSession(r.id);
			} else e.setState({ selectedWorkspace: "" });
		}
	}, E = s?.state || "reconnecting", D = E === "live" ? c === "full" ? 4 : 3 : E === "stale" ? 2 : 1;
	return /* @__PURE__ */ (0, U.jsxs)("aside", {
		className: "sidebar",
		"aria-label": "Workspace und Sessions",
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "sidebar-scroll",
				children: [
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "sb-section",
						children: [
							/* @__PURE__ */ (0, U.jsx)("div", {
								className: "sb-head",
								children: /* @__PURE__ */ (0, U.jsxs)("span", { children: ["PROJEKTE", /* @__PURE__ */ (0, U.jsxs)("small", { children: ["Werkstatt · ", d.length] })] })
							}),
							/* @__PURE__ */ (0, U.jsxs)("div", {
								className: "sb-drop" + (f ? " is-over" : ""),
								onDragOver: (e) => {
									e.preventDefault(), p(!0);
								},
								onDragLeave: () => p(!1),
								onDrop: x,
								onClick: () => b(),
								role: "button",
								tabIndex: 0,
								onKeyDown: (e) => {
									(e.key === "Enter" || e.key === " ") && (e.preventDefault(), b());
								},
								title: "Ordner hierher ziehen oder im Ordnerbaum wählen",
								children: [/* @__PURE__ */ (0, U.jsx)("span", {
									className: "sb-drop-icon",
									"aria-hidden": "true",
									children: "＋"
								}), /* @__PURE__ */ (0, U.jsx)("span", { children: "Workspace hinzufügen" })]
							}),
							/* @__PURE__ */ (0, U.jsx)("div", {
								className: "sb-list",
								children: d.map((e) => /* @__PURE__ */ (0, U.jsxs)(_.Fragment, { children: [/* @__PURE__ */ (0, U.jsxs)("div", {
									className: "sb-item" + (e.ws && a === e.ws.id ? " is-active" : "") + (e.ws && e.ws.available === !1 ? " is-disabled" : ""),
									title: `${e.label}${e.ws?.folder ? " · " + e.ws.folder : ""} (${e.ws ? e.ws.available ? e.ws.readOnly ? "read-only" : "schreibbar" : "inaktiv" : "lokal"}${e.ws?.reason ? " · " + e.ws.reason : ""})`,
									children: [/* @__PURE__ */ (0, U.jsxs)("button", {
										type: "button",
										className: "sb-main",
										disabled: e.ws?.available === !1,
										"aria-disabled": e.ws?.available === !1 || void 0,
										onClick: () => e.ws && T({
											kind: "workspace",
											id: e.ws.id,
											disabled: e.ws.available === !1
										}),
										children: [
											/* @__PURE__ */ (0, U.jsx)("span", {
												className: "sb-icon",
												children: /* @__PURE__ */ (0, U.jsx)(Vt, {})
											}),
											/* @__PURE__ */ (0, U.jsxs)("span", {
												className: "sb-text",
												children: [/* @__PURE__ */ (0, U.jsx)("span", {
													className: "sb-title",
													children: e.label
												}), e.ws?.folder ? /* @__PURE__ */ (0, U.jsxs)("span", {
													className: "sb-sub",
													children: [
														e.ws.folder,
														" · ",
														e.ws.available ? e.ws.readOnly ? "read-only" : "schreibbar" : "inaktiv"
													]
												}) : null]
											}),
											e.ws && a === e.ws.id ? /* @__PURE__ */ (0, U.jsx)("span", {
												className: "sb-spark",
												"aria-hidden": "true",
												children: "✦"
											}) : null
										]
									}), /* @__PURE__ */ (0, U.jsxs)("span", {
										className: "sb-session-actions",
										children: [/* @__PURE__ */ (0, U.jsx)("button", {
											type: "button",
											className: "sb-act",
											title: "Neue Session in diesem Workspace (sauberer Start, leeres Forum)",
											"aria-label": `Neue Session in ${e.label}`,
											onClick: (t) => {
												t.stopPropagation(), w(e.ws);
											},
											children: "+"
										}), e.ws?.removable ? /* @__PURE__ */ (0, U.jsx)("button", {
											type: "button",
											className: "sb-act is-danger",
											title: "Workspace entfernen — Ordnerwahl im Dialog",
											"aria-label": `${e.label} aus der Registry entfernen`,
											onClick: (t) => {
												t.stopPropagation(), y.askWorkspace(e.ws);
											},
											children: "×"
										}) : null]
									})]
								}), e.sessions.map(C)] }, e.key))
							})
						]
					}),
					/* @__PURE__ */ (0, U.jsx)(Mt, { store: e }),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "sb-section",
						children: [/* @__PURE__ */ (0, U.jsx)("div", {
							className: "sb-head",
							children: /* @__PURE__ */ (0, U.jsxs)("span", { children: ["ARCHIV", /* @__PURE__ */ (0, U.jsxs)("small", { children: ["Chronik · ", u.length] })] })
						}), /* @__PURE__ */ (0, U.jsx)("div", {
							className: "sb-list",
							children: u.length ? u.map((t) => {
								let n = Be(t);
								return /* @__PURE__ */ (0, U.jsxs)("div", {
									className: "sb-item sb-archiv" + (t.id === i ? " is-active" : ""),
									children: [/* @__PURE__ */ (0, U.jsxs)("button", {
										type: "button",
										className: "sb-main",
										onClick: () => e.selectSession(t.id),
										title: `${t.name} · ${n}`,
										"aria-current": t.id === i ? "true" : void 0,
										children: [/* @__PURE__ */ (0, U.jsx)("span", {
											className: "sb-icon",
											children: /* @__PURE__ */ (0, U.jsx)(Ht, {})
										}), /* @__PURE__ */ (0, U.jsxs)("span", {
											className: "sb-text",
											children: [/* @__PURE__ */ (0, U.jsx)("span", {
												className: "sb-title",
												children: t.name
											}), /* @__PURE__ */ (0, U.jsx)("span", {
												className: "sb-sub",
												children: n
											})]
										})]
									}), /* @__PURE__ */ (0, U.jsxs)("span", {
										className: "sb-session-actions",
										children: [/* @__PURE__ */ (0, U.jsx)("button", {
											type: "button",
											className: "sb-act",
											title: "Wiederherstellen",
											"aria-label": `${t.name} wiederherstellen`,
											onClick: (n) => {
												n.stopPropagation(), e.restoreArchivedSession(t.id);
											},
											children: "↺"
										}), /* @__PURE__ */ (0, U.jsx)("button", {
											type: "button",
											className: "sb-act is-danger",
											title: "Endgueltig loeschen (Workspace bleibt)",
											"aria-label": `${t.name} endgueltig loeschen`,
											onClick: (e) => {
												e.stopPropagation(), y.askSession(t);
											},
											children: "×"
										})]
									})]
								}, t.id);
							}) : /* @__PURE__ */ (0, U.jsx)("div", {
								className: "sb-empty",
								children: "Archiv leer"
							})
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, U.jsx)(Lt, {
				store: e,
				open: m,
				initialPath: g.path,
				initialName: g.name,
				notice: g.notice,
				onClose: () => h(!1)
			}),
			/* @__PURE__ */ (0, U.jsxs)("button", {
				type: "button",
				id: "sb-github-open",
				className: "sb-github",
				onClick: () => e.setState({ drawer: {
					open: !0,
					kind: "github",
					title: "GitHub",
					payload: null,
					returnToId: "sb-github-open"
				} }),
				title: "GitHub verbinden und Worktrees verwalten",
				children: [/* @__PURE__ */ (0, U.jsx)("span", {
					className: "sb-github-mark",
					"aria-hidden": "true",
					children: "⌥"
				}), "GitHub-Verbindung"]
			}),
			/* @__PURE__ */ (0, U.jsxs)("button", {
				type: "button",
				id: "sb-perf-open",
				className: "sb-status-card",
				"data-state": E,
				onClick: () => e.openPerfDossier("sb-perf-open"),
				title: "Verbindung zum Daemon · Gilden-Puls · Leistung & Qualitätsstufen öffnen",
				children: [/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "sb-status-left",
					children: [/* @__PURE__ */ (0, U.jsx)("span", {
						className: "sb-status-kicker",
						children: "Verbindung"
					}), /* @__PURE__ */ (0, U.jsxs)("span", {
						className: "sb-status-val",
						children: [/* @__PURE__ */ (0, U.jsx)("i", {
							className: "sb-status-dot",
							"aria-hidden": "true"
						}), rt(E)]
					})]
				}), /* @__PURE__ */ (0, U.jsx)("div", {
					className: "sb-signal",
					"aria-hidden": "true",
					children: [
						1,
						2,
						3,
						4
					].map((e) => /* @__PURE__ */ (0, U.jsx)("span", { className: e <= D ? "on" : "" }, e))
				})]
			}),
			y.dialog
		]
	});
}
// factory/ui/graph-geometry.js
var Wt = 1060, Gt = {
	dx: 800,
	dy: 280
}, Kt = {
	px: 975,
	py: 280
}, qt = [
	{
		x: 300,
		y: 130
	},
	{
		x: 470,
		y: 120
	},
	{
		x: 640,
		y: 168
	},
	{
		x: 330,
		y: 390
	},
	{
		x: 500,
		y: 420
	},
	{
		x: 660,
		y: 380
	}
];
function Jt(e, t) {
	return t || e > .9 ? "bad" : e > .6 ? "warm" : "signal";
}
function Yt(e) {
	return 1.4 + Math.min(6, Math.max(0, Math.log10((e || 0) + 10) - .6));
}
function Xt(e, t = 26) {
	let n = String(e || "").replace(/\s+/g, " ").trim();
	return n ? n.length > t ? n.slice(0, t - 1).trimEnd() + "…" : n : "";
}
var Zt = /* @__PURE__ */ new Set([
	"orchestrator",
	"department-manager",
	"team-lead"
]), Qt = /* @__PURE__ */ new Set([
	"crosscheck",
	"test-agent",
	"static-analyst",
	"reviewer",
	"auditor"
]);
function $t(e) {
	let t = 0x811c9dc5, n = String(e || "");
	for (let e = 0; e < n.length; e += 1) t ^= n.charCodeAt(e), t = Math.imul(t, 16777619);
	return t >>> 0;
}
function en({ nodes: e = [], jobs: t = [], pairs: n = /* @__PURE__ */ new Map(), runningRoles: r = /* @__PURE__ */ new Set(), pingState: i = /* @__PURE__ */ new Map(), roleOfJob: a = /* @__PURE__ */ new Map(), nodeOfRole: o = /* @__PURE__ */ new Map() } = {}) {
	let s = /* @__PURE__ */ new Map(), c = /* @__PURE__ */ new Map(), l = /* @__PURE__ */ new Map();
	if (!e.length) return {
		posOf: s,
		nodeTiers: c,
		nodeColumns: l,
		hierarchyActive: !1
	};
	let u = new Map(t.map((e) => [e.id, e])), d = /* @__PURE__ */ new Map(), f = /* @__PURE__ */ new Map(), p = !1;
	for (let e of t) {
		if (!e?.parentId || !e.role) continue;
		let t = a.get(e.parentId) || u.get(e.parentId)?.role;
		t && t !== e.role && o.has(t) && o.has(e.role) && (p = !0, d.has(t) || d.set(t, /* @__PURE__ */ new Set()), d.get(t).add(e.role), f.has(e.role) || f.set(e.role, /* @__PURE__ */ new Set()), f.get(e.role).add(t));
	}
	let m = /* @__PURE__ */ new Map();
	for (let t of e) (Zt.has(t.role) || d.has(t.role) && !f.has(t.role)) && m.set(t.role, 1);
	for (let t = 0; t < Math.min(6, e.length); t += 1) for (let [e, t] of d) {
		let n = m.get(e) || 1;
		for (let e of t) {
			let t = Math.min(3, n + 1);
			t > (m.get(e) || 0) && m.set(e, t);
		}
	}
	for (let t of e) {
		let e = m.get(t.role) || (Zt.has(t.role) ? 1 : Qt.has(t.role) ? 3 : 2);
		c.set(t.id, e);
	}
	let h = t.filter((e) => [
		"queued",
		"running",
		"waiting"
	].includes(String(e.state || ""))).length, g = !!(n && n.size);
	if (e.length <= qt.length && !p && h <= 1 && !g && t.length <= 1) return e.forEach((e, t) => {
		let n = qt[t % qt.length];
		s.set(e.id, {
			x: n.x,
			y: n.y
		}), l.set(e.id, t % 3 + 1);
	}), {
		posOf: s,
		nodeTiers: c,
		nodeColumns: l,
		hierarchyActive: !1
	};
	let _ = [
		266,
		458,
		644
	], v = [
		[],
		[],
		[]
	], y = [];
	for (let t of e) {
		let e = c.get(t.id) || 2, n = Math.max(0, Math.min(2, e - 1));
		v[n].length < 3 ? v[n].push(t) : y.push({
			node: t,
			preferredLane: n
		});
	}
	for (let e of y) {
		let t = [
			0,
			1,
			2
		].filter((e) => v[e].length < 3).sort((t, n) => Math.abs(t - e.preferredLane) - Math.abs(n - e.preferredLane) || v[t].length - v[n].length || t - n)[0];
		t !== void 0 && v[t].push(e.node);
	}
	for (let e = 0; e < v.length; e += 1) {
		let t = v[e], n = t.length === 1 ? [280] : t.length === 2 ? [180, 380] : [
			112,
			280,
			420
		];
		t.forEach((t, a) => {
			let o = $t(t.id + ":" + t.role), c = r.has(t.role) ? 9 : i.get(t.role) === "open" ? -7 : 0, u = (o % 5 - 2) * 1.25, d = (Math.floor(o / 5) % 7 - 3) * 1.5;
			s.set(t.id, {
				x: Math.round(_[e] + c + u),
				y: Math.round(n[a] + d)
			}), l.set(t.id, e + 1);
		});
	}
	return {
		posOf: s,
		nodeTiers: c,
		nodeColumns: l,
		hierarchyActive: p || new Set(c.values()).size > 1
	};
}
// factory/ui/l4-phases.js
function tn(e) {
	if (!e || typeof e != "object") return {
		id: "queued",
		label: "eingereiht",
		order: 0,
		outcome: "unknown"
	};
	let t = String(e.state || "queued"), n = String(e.status || "");
	return t === "queued" ? {
		id: "queued",
		label: "eingereiht",
		order: 0,
		outcome: "pending"
	} : t === "waiting" ? {
		id: "waiting",
		label: "wartet",
		order: 2,
		outcome: "waiting"
	} : t === "running" ? e.cancelRequested || n === "verifying" || n === "retrying" ? {
		id: "verifying",
		label: "pruefung",
		order: 3,
		outcome: e.cancelRequested ? "cancelling" : n
	} : {
		id: "running",
		label: "laeuft",
		order: 1,
		outcome: "active"
	} : t === "complete" && Number(e.exit) === 0 ? {
		id: "terminal",
		label: n === "complete_with_errors" ? "abgeschlossen (warnung)" : "fertig",
		order: 4,
		outcome: n === "complete_with_errors" ? "warn" : "complete"
	} : t === "cancelled" || Number(e.exit) === 98 ? {
		id: "terminal",
		label: "abgebrochen",
		order: 4,
		outcome: "cancelled"
	} : t === "blocked" || Number(e.exit) === 96 ? {
		id: "terminal",
		label: "blockiert",
		order: 4,
		outcome: "blocked"
	} : {
		id: "terminal",
		label: "gescheitert",
		order: 4,
		outcome: "failed"
	};
}
function nn(e = []) {
	let t = {
		queued: 0,
		running: 0,
		waiting: 0,
		verifying: 0,
		terminal: 0
	};
	for (let n of e || []) {
		let e = tn(n);
		t[e.id] = (t[e.id] || 0) + 1;
	}
	return t;
}
// factory/ui/avatar-manifest.js
var rn = "shinon", an = /* @__PURE__ */ new Set(["shinon"]), on = Object.freeze({
	version: 1,
	source: "factory/ui/cast.js",
	agents: Object.freeze(de.map((e) => Object.freeze({
		id: e.id,
		role: e.role,
		name: e.name,
		perspective: e.perspective,
		accent: e.accent,
		...an.has(e.id) ? { avatar: Object.freeze({
			role: e.role,
			stateMachine: !0
		}) } : {}
	})))
}), sn = Object.freeze([
	Object.freeze({
		id: "idle",
		health: "idle",
		label: "ruht"
	}),
	Object.freeze({
		id: "active",
		health: "running",
		label: "schmiedet"
	}),
	Object.freeze({
		id: "review",
		health: "verifying",
		label: "wägt ab"
	}),
	Object.freeze({
		id: "waiting",
		health: "waiting",
		label: "harrt"
	}),
	Object.freeze({
		id: "failed",
		health: "failed",
		label: "gescheitert"
	}),
	Object.freeze({
		id: "done",
		health: "healthy",
		label: "gestärkt"
	})
]), cn = new Set(sn.map((e) => e.id));
function ln(e) {
	return sn.find((t) => t.id === e) || sn[0];
}
function un(e) {
	return on.agents.find((t) => t.id === e) || on.agents[0];
}
function dn(e, t) {
	return String(e || "") === "shinon" ? `/ui/state-${rn}-${cn.has(String(t)) ? String(t) : "idle"}-cut.png` : null;
}
function fn(e = rn) {
	return `/ui/agent-${String(e || "shinon")}.png`;
}
// factory/web/Avatar.jsx
var pn = Object.freeze({
	running: "active",
	verifying: "review",
	healthy: "done",
	blocked: "failed",
	queued: "waiting"
});
function mn(e) {
	let t = String(e || "idle");
	return pn[t] || t;
}
function hn({ role: e, state: t = "idle", size: n = 22 }) {
	let r = String(e ?? ""), i = Fe(r), a = i?.id === "shinon" ? un(i.id) : null, o = a ? mn(t) : null, s = wt(Te(r)), c = (0, _.useMemo)(() => {
		let e = [];
		if (a) {
			let t = dn(a.id, o);
			t && e.push(t), e.push(fn(a.id));
		}
		return s && e.push(s), [...new Set(e)];
	}, [
		r,
		a,
		o,
		s
	]), [l, u] = (0, _.useState)(0), [d, f] = (0, _.useState)(!c.length);
	(0, _.useEffect)(() => {
		u(0), f(!c.length);
	}, [c]);
	let p = c[Math.min(l, c.length - 1)] || null, m = a ? `${a.name} · ${ln(o).label}` : r, h = String(a?.name || r || "?").slice(0, 2).toUpperCase(), g = Oe(r);
	return /* @__PURE__ */ (0, U.jsx)("span", {
		className: "avatar" + (n < 22 ? " sm" : ""),
		style: {
			"--ring": g,
			width: `${n}px`,
			height: `${n}px`
		},
		title: m,
		"data-persona": a?.name || void 0,
		"data-state": o || void 0,
		"data-fallback": l > 0 ? "portrait" : void 0,
		children: d || !p ? /* @__PURE__ */ (0, U.jsx)("span", {
			className: "avatar-glyph",
			"aria-hidden": "true",
			children: h
		}) : /* @__PURE__ */ (0, U.jsx)("img", {
			src: p,
			alt: "",
			width: n,
			height: n,
			loading: "lazy",
			decoding: "async",
			onError: () => {
				l < c.length - 1 ? u((e) => e + 1) : f(!0);
			}
		})
	});
}
// factory/ui/job-report.js
var gn = Object.freeze({
	tone: "sachlich",
	note: "",
	sound: !0
});
function _n(e) {
	let t = Me(e);
	return {
		name: t.name,
		perspective: t.perspective || t.name,
		portraitRole: t.canonicalRole,
		tone: Ae(e)
	};
}
var vn = Object.freeze({
	orchestrator: Object.freeze({
		id: "orchestrator",
		role: "orchestrator",
		roleTitle: "Die Orchestratorin",
		..._n("orchestrator"),
		aliases: je("orchestrator"),
		aspect: "Lage und Entscheidung",
		priority: "Zusammenhang vor Tempo",
		layout: "lageplan",
		voice: "bestimmt, knapp, ordnend",
		kicker: "Lageplan",
		paperLabel: "Lagebericht",
		stamp: "Faden gehalten",
		resultTitle: "Die Lage",
		focusTitle: "Der nächste Zug",
		image: "die Halle, in der alle Fäden zusammenlaufen",
		intro: (e, t) => `${e} steht in der Halle und hält die Fäden zusammen: \u201e${t}\u201c ist durch, und der nächste Zug wird aus der Lage heraus bestimmt, nicht aus dem Kalender.`,
		interim: (e) => `${e} hält den Faden in der Halle, auch wenn der Kontext an einer Stelle gekürzt wurde.`,
		interimFocus: ({ reasons: e }) => e.includes("decision") ? "Eine Entscheidung ist gefallen, und sie trägt den nächsten Zug. Was sie kostet, wird erst sichtbar, wenn die Delegation sie wirklich umsetzt." : e.includes("hindrance") ? "Ein Hindernis steht im Weg, und es hilft nichts, so zu tun, als wäre die Halle frei. Der Schnitt gehört hierher, nicht ans Ende." : "Die Lage hat sich bewegt, und ich lege den nächsten Schritt offen auf den Tisch, statt ihn im Hintergrund zu verschieben.",
		focus: ({ status: e, acceptance: t, issues: n }) => e === "failed" || e === "blocked" ? "Der Lauf ist nicht durchgekommen. Die Akte nennt den Status; die Entscheidung bleibt beim Team." : t ? `Die Abnahme ist notiert: ${t}${n.length ? " Offene Punkte bleiben trotzdem auf dem Tisch." : ""}` : "Eine Abnahme steht nicht in der Akte. Das ist keine Kleinigkeit: ohne sie ist „fertig“ nur ein Wort."
	}),
	main: Object.freeze({
		id: "main",
		role: "main",
		roleTitle: "Der Solo Developer",
		..._n("main"),
		aliases: je("main"),
		aspect: "Vertrag und Werkbank",
		priority: "Prüfen, freigeben, liefern",
		layout: "werkbank",
		voice: "handwerklich, direkt, knapp",
		kicker: "Werkbank",
		paperLabel: "Werkbankzettel",
		stamp: "Geliefert",
		resultTitle: "Was auf der Bank liegt",
		focusTitle: "Der nächste Handgriff",
		image: "die Werkbank mit dem Prüfstand daneben",
		intro: (e, t) => `${e} legt es auf die Werkbank: \u201e${t}\u201c ist geprüft, aber noch nicht automatisch abgenommen. Was auf der Bank liegt, wird nicht schöngeredet.`,
		interim: (e) => `${e} hat auf der Werkbank Platz gemacht, damit die Arbeit weitergehen kann.`,
		interimFocus: ({ reasons: e }) => e.includes("failed_check") ? "Am Prüfstand ist etwas gekippt, und das muss man nicht erklären, man muss es beheben. Ich halte den Fehler offen, bis er weg ist." : e.includes("acceptance") ? "Die Abnahme ist erreicht, und sie zählt nur, weil ein Beleg darunter steht. Ohne den wäre das Stück nur behauptet." : "Der Kontext ist kürzer geworden, die Arbeit nicht. Was auf der Bank bleibt, muss den nächsten Handgriff tragen.",
		focus: ({ evidence: e, issues: t, status: n, acceptance: r }) => n === "failed" || n === "blocked" ? "Die Lieferung ist nicht rausgegangen. Kein schöner Abschluss, aber ein ehrlicher." : r ? e.length ? `Was auf der Bank liegt, hat einen Beleg darunter. ${t.length ? "Offene Punkte bleiben liegen und werden nicht weggeredet." : "Kein offener Punkt liegt daneben."}` : "Es gibt keinen Beleg im Contract. Die Lieferung steht, der Beweis fehlt." : "Keine Abnahme in der Akte. Dann ist das hier eine Bank, kein Versand."
	}),
	editor: Object.freeze({
		id: "editor",
		role: "editor",
		roleTitle: "Die Edit-Expertin",
		..._n("editor"),
		aliases: je("editor"),
		aspect: "Änderung und Nachprüfung",
		priority: "Nachlesen vor Behaupten",
		layout: "uhrwerk",
		voice: "bestimmt, trocken, gemessen",
		kicker: "Uhrwerk",
		paperLabel: "Messblatt",
		stamp: "Nachgelesen",
		resultTitle: "Der Schnitt",
		focusTitle: "Die Naht",
		image: "das Uhrwerk mit der Naht, die nachgelesen wird",
		intro: (e, t) => `${e} hat den Schnitt gesetzt: „${t}“. Die Naht ist nachgelesen.`,
		interim: (e) => `${e} hat die Naht nachgeschnitten, damit der Stoff wieder sauber liegt.`,
		interimFocus: ({ reasons: e }) => e.includes("finding") ? "Ein neuer Befund hat den Schnitt verändert. Ich schreibe ihn so auf, dass man ihn nachmessen kann, statt ihn zu behaupten." : "Die Form ist kürzer geworden. Ob der Inhalt trägt, entscheidet der nächste Lauf, nicht diese Zusammenfassung.",
		focus: ({ acceptance: e, evidence: t }) => e ? `Die Abnahme lautet: ${e}${t.length ? " Die Belege stehen darunter, nicht im Kleingedruckten." : ""}` : "Die Abnahme fehlt. Ohne sie bleibt die Änderung eine Behauptung mit guter Typografie."
	}),
	"evil-twin": Object.freeze({
		id: "evil-twin",
		role: "evil-twin",
		roleTitle: "The Evil Rein",
		..._n("evil-twin"),
		aliases: je("evil-twin"),
		aspect: "Risiko und Gegenbeleg",
		priority: "Gegenposition vor Ergebnis",
		layout: "revue",
		voice: "schneidend, trocken, präzise",
		kicker: "Rote Revision",
		paperLabel: "Revisionszettel",
		stamp: "Zerlegt",
		resultTitle: "Der Einwand",
		focusTitle: "Was brechen kann",
		image: "der Prüfstand, auf dem jede Behauptung zuerst bricht",
		intro: (e, t) => `${e} hat den Entwurf noch einmal auf den Tisch gelegt: „${t}“ ist durch, aber nicht ungeprüft.`,
		interim: (e) => `${e} hat den Zwischenstand auf dem Prüfstand zerlegt, statt ihn abzunicken.`,
		interimFocus: ({ reasons: e }) => e.includes("hindrance") ? "Hier steht das Hindernis, und ich verwerfe die bequeme Richtung. Wer jetzt einfach weitermacht, baut über den Riss hinweg." : e.includes("failed_check") ? "Die Prüfung ist gekippt. Das ist kein Schönheitsfehler am Rand, das ist der Punkt, an dem die Behauptung fallen muss." : "Eine Verdichtung ist kein Beweis. Sie kann Belege verlieren, wenn niemand sie nachliest, also lese ich nach.",
		focus: ({ issues: e }) => e.length ? `Der Einwand steht: ${e.slice(0, 3).join(" · ")}.` : "Kein belegter Einwand im Contract. Das ist kein Freispruch; es heißt nur, dass niemand einen Gegenbeleg eingetragen hat."
	}),
	crosscheck: Object.freeze({
		id: "crosscheck",
		role: "crosscheck",
		roleTitle: "Die Zeugin mit zwei Blicken",
		..._n("crosscheck"),
		aliases: je("crosscheck"),
		aspect: "Beleg und Gegenprobe",
		priority: "Beweis vor Behauptung",
		layout: "pruefblatt",
		voice: "misstrauisch, doppelspurig, prüfend",
		kicker: "Prüfblatt",
		paperLabel: "Prüfblatt",
		stamp: "Gegengeprüft",
		resultTitle: "Befund",
		focusTitle: "Gegenprobe",
		image: "der Zeugenstand mit zwei Spuren, die nebeneinander liegen",
		intro: (e, t) => `${e} hat zwei Spuren gegengeprüft: „${t}“ ist beendet, der Befund liegt vor.`,
		interim: (e) => `${e} hat im Zeugenstand abgeglichen, was die Verdichtung behauptet und was die Belege hergeben.`,
		interimFocus: ({ reasons: e }) => e.includes("acceptance") ? "Die Abnahme steht im Protokoll, weil ein Beleg darunter liegt. Was ohne Beleg wäre, würde ich anzweifeln, und sei es noch so plausibel." : "Was nicht unter dem Befund steht, ist nicht belegt. Zwei Aussagen sind noch kein Beweis, auch wenn sie gleich klingen.",
		focus: ({ evidence: e, acceptance: t, issues: n }) => `${e.length ? "Unter dem Befund liegt ein Beleg, und das ist die ganze Stärke dieser Spur." : "Kein Beleg liegt darunter. Damit ist der Befund nicht gedeckt, so sauber er auch formuliert ist."}${t ? ` Die Abnahme lautet, dass ${t}` : " Eine Abnahme fehlt, und sie fehlt nicht aus Versehen."}${n.length ? " Offene Hinweise stehen noch im Protokoll und werden nicht still gestrichen." : ""}`
	})
}), yn = Object.freeze(Object.values(vn)), bn = Object.freeze({
	"department-manager": "orchestrator",
	"team-lead": "orchestrator",
	thinker: "editor",
	atomizer: "main",
	"static-analyst": "main",
	"test-agent": "crosscheck",
	"art-director": "editor",
	runner: "main",
	agent: "main"
});
function xn(e) {
	return vn[bn[String(e || "").toLowerCase()] || "main"];
}
var Sn = Object.freeze({
	complete: "abgeschlossen",
	done: "abgeschlossen",
	blocked: "blockiert",
	failed: "fehlgeschlagen",
	error: "fehlgeschlagen",
	cancelled: "abgebrochen",
	canceled: "abgebrochen",
	invalid_contract: "Regel verletzt",
	complete_with_warnings: "abgeschlossen, mit Hinweisen"
});
function Cn(e) {
	let t = we(e);
	if (vn[t]) return vn[t];
	let n = String(e || "").toLowerCase();
	if (vn[n]) return vn[n];
	for (let e of yn) if (Array.isArray(e.aliases) && e.aliases.includes(n)) return e;
	return xn(e);
}
Object.freeze(yn.map((e) => e.id));
function wn(e, t, n, r) {
	return e.id === "main" ? n === "failed" || n === "blocked" || n === "cancelled" ? "Nicht abgenommen" : r ? "Geliefert" : "Nicht abgenommen" : e.stamp;
}
function Tn(e = {}) {
	return {
		tone: (/* @__PURE__ */ new Set([
			"sachlich",
			"knapp",
			"warm",
			"sarkastisch"
		])).has(e.tone) ? e.tone : gn.tone,
		note: String(e.note || "").replace(/\s+/g, " ").trim().slice(0, 320),
		sound: e.sound === void 0 ? gn.sound : !!e.sound
	};
}
function En(e = {}) {
	let t = e.contract;
	if (!t) return {};
	if (typeof t == "object") return t;
	let n = String(t), r = n.indexOf("{"), i = n.lastIndexOf("}");
	if (r < 0 || i <= r) return {};
	try {
		let e = JSON.parse(n.slice(r, i + 1));
		return e && typeof e == "object" ? e : {};
	} catch {
		return {};
	}
}
function Dn(e = {}) {
	let t = String(e.state || e.status || "").toLowerCase();
	if (t === "blocked") return "blocked";
	if (t === "cancelled" || t === "canceled") return "cancelled";
	if (t === "failed" || t === "error" || t === "invalid_contract") return "failed";
	if (t === "complete" || t === "done" || t === "complete_with_warnings") return "complete";
	let n = Number(e.exit);
	return Number.isFinite(n) && n > 0 ? "failed" : t || "complete";
}
function On(e = {}) {
	let t = Dn(e);
	return Sn[t] || t || "unbekannt";
}
function kn(e = {}) {
	let t = Dn(e);
	return t === "failed" || t === "blocked" || t === "cancelled" ? "bad" : String(e.state || e.status || "").toLowerCase() === "complete_with_warnings" ? "warn" : "ok";
}
function An(e) {
	return String(e || "").replace(/\\n/g, "\n").replace(/(^|\n)\s*CONTRACT\s*:[\s\S]*$/i, " ").replace(/^```[a-z0-9_-]*\s*$/gim, "").replace(/```/g, "").replace(/^#{1,6}\s+/gm, "").replace(/^\s*[-*•]\s+/gm, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
function jn(e, t) {
	let n = String(e || "").trim();
	if (n.length <= t) return n;
	let r = n.slice(0, t), i = Math.max(r.lastIndexOf(". "), r.lastIndexOf("! "), r.lastIndexOf("? "), r.lastIndexOf("; "), r.lastIndexOf("\n"));
	return (i >= Math.floor(t * .45) ? r.slice(0, i + 1) : r.replace(/\s+\S*$/, "")).trim() + " …";
}
function Mn(e, t = 900) {
	return jn(An(e).replace(/\s+/g, " "), t);
}
var Nn = /(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+(?:\.\w+)?(?::\d+)?/g, Pn = /KONTEXT VERDICHTET|aeltere Nachricht\(en\)|ältere Nachrichten|zusammengefasst\s*\(|Tool-Ergebnis|Assistant-Antwort|\b\d[\d.,]*\s*(?:kB|B|Bytes?)\b|evidence-sieve|tail-window|contract-anchor|insight-report/i;
function Fn(e) {
	return String(e || "").replace(/`[^`]*`/g, " ").replace(Nn, " ").replace(/\b[a-zA-Z_][\w]*\(/g, " ").replace(/\s+/g, " ").trim();
}
function In(e) {
	let t = Fn(Mn(e, 260));
	return !t || Pn.test(t) || t.length < 12 || !/[A-Za-zÄÖÜäöüß]{4,}/.test(t) ? "" : Rn(t);
}
function Ln(e = {}) {
	let t = [...Array.isArray(e.substanceLines) ? e.substanceLines : [], ...Array.isArray(e.evidence) ? e.evidence : []], n = [];
	for (let e of t) {
		let t = In(e);
		if (!t) continue;
		let r = t.slice(0, 60);
		if (!n.some((e) => e.startsWith(r) || t.startsWith(e.slice(0, 60))) && (n.push(t), n.length >= 4)) break;
	}
	return n.length ? n.join(" ") : "Im Verdichteten liegt kein belegter Satz, der einen Bericht tragen würde. Der Lauf geht weiter, und was wichtig wurde, wird an seinem Ort berichtet.";
}
function Rn(e) {
	let t = String(e || "").trim();
	if (!t) return "";
	let n = t.replace(/^([a-zäöüß])/, (e) => e.toUpperCase());
	return /[.!?…:]$/.test(n) ? n : n + ".";
}
function zn(e, t = 68) {
	let n = An(e).replace(/\s+/g, " ").trim();
	return n ? n.length > t ? n.slice(0, t - 1).replace(/\s+\S*$/, "") + "…" : n : "Auftrag";
}
function Bn(e = {}) {
	let t = En(e), n = [
		t.summary,
		t.board?.summary,
		e.summary,
		e.resultPreview,
		e.result,
		e.error
	];
	for (let e of n) {
		let t = Mn(e, 720);
		if (t && !/^\{/.test(t)) return t;
	}
	return Dn(e) === "complete" ? "Der Lauf ist beendet. Ein ausformuliertes Ergebnis liegt nicht vor." : `Der Lauf wurde mit dem Status „${On(e)}“ beendet. Ein Ergebnisbericht liegt nicht vor.`;
}
function Vn(e = {}) {
	return e.compression ? `Zwischenbericht von ${Cn(e.role).name}` : zn(e.task || e.title || "Auftrag ohne Titel");
}
function Hn(e = {}) {
	let t = Date.parse(e.startedAt || e.createdAt || ""), n = Date.parse(e.finishedAt || "");
	if (!Number.isFinite(t) || !Number.isFinite(n) || n < t) return "nicht erfasst";
	let r = Math.round((n - t) / 1e3);
	if (r < 60) return `${r} s`;
	let i = Math.floor(r / 60), a = r % 60;
	return i < 60 ? `${i}:${String(a).padStart(2, "0")} min` : `${Math.floor(i / 60)} h ${String(i % 60).padStart(2, "0")} min`;
}
function Un() {
	return [];
}
function Wn(e = []) {
	return e.includes("failed_check") ? "Prüfung gekippt" : e.includes("hindrance") ? "Hindernis erkannt" : e.includes("acceptance") ? "Abnahme erreicht" : e.includes("decision") ? "Entscheidung gefallen" : e.includes("finding") ? "Neuer Befund" : "Im Lauf geprüft";
}
function Gn(e = {}) {
	if (e.compression) return Un(e);
	let t = En(e), n = [{
		label: "Status",
		value: On(e)
	}, {
		label: "Dauer",
		value: Hn(e)
	}];
	if (e.finishedAt) {
		let t = new Date(e.finishedAt);
		Number.isNaN(t.getTime()) || n.push({
			label: "Beendet",
			value: t.toLocaleString("de-DE", {
				dateStyle: "short",
				timeStyle: "short"
			})
		});
	}
	return t.acceptance && n.push({
		label: "Abnahme",
		value: Mn(t.acceptance, 180)
	}), n;
}
function Kn(e = {}) {
	if (e.compression) {
		let t = Array.isArray(e.compression.substanceLines) ? e.compression.substanceLines : [], n = Array.isArray(e.compression.evidence) ? e.compression.evidence : [];
		return [...t, ...n].map((e) => In(e)).filter((e, t, n) => e && !n.slice(0, t).some((t) => t === e || t.startsWith(e) || e.startsWith(t))).slice(0, 7);
	}
	let t = En(e), n = [], r = (e) => {
		let t = In(e);
		t && !n.includes(t) && n.push(t);
	};
	for (let e of Array.isArray(t.evidence) ? t.evidence : []) r(e);
	for (let e of Array.isArray(t.board?.checked) ? t.board.checked : []) r("geprüft: " + e);
	for (let e of Array.isArray(t.board?.knownIssues) ? t.board.knownIssues : []) r("Hinweis: " + e);
	for (let e of Array.isArray(t.board?.openTasks) ? t.board.openTasks : []) r("offen: " + e);
	return n.slice(0, 7);
}
function qn(e = {}) {
	let t = En(e);
	return [...Array.isArray(t.board?.knownIssues) ? t.board.knownIssues : [], ...Array.isArray(t.board?.openTasks) ? t.board.openTasks : []].map((e) => Mn(e, 160)).filter(Boolean);
}
function Jn(e, t, n) {
	let { result: r, evidence: i, note: a, interim: o } = n;
	return [
		o ? {
			id: "verlauf",
			title: e.resultTitle,
			body: n.digest
		} : r,
		{
			id: `fokus-${e.id}`,
			title: e.focusTitle,
			body: n.focus
		},
		o ? null : i,
		a
	].filter(Boolean);
}
function Yn(e = {}, t = {}) {
	let n = Cn(e.role), r = Tn(t), i = {
		...r,
		tone: n.tone
	}, a = e.compression || null, o = !!a, s = zn(e.task), c = Bn(e), l = o ? "running" : Dn(e), u = o ? "info" : kn(e), d = En(e), f = Kn(e), p = qn(e), m = Mn(d.acceptance, 180), h = n.name || V(e.role || "agent"), g = o && Array.isArray(a.substanceReasons) ? a.substanceReasons : [], _ = Rn(`${o ? n.interim(h) : n.intro(h, s)}${o ? "" : u === "bad" ? ` Der Lauf ist nicht sauber durchgekommen; der Status lautet „${On(e)}“.` : u === "warn" ? " Der Lauf ist abgeschlossen, aber es gibt offene Hinweise." : ""}`.replace(/\s+/g, " ").trim()), v = o ? n.interimFocus({
		evidence: f,
		compression: a,
		summary: c,
		reasons: g
	}) : n.focus({
		status: l,
		acceptance: m,
		evidence: f,
		issues: p,
		summary: c
	}), y = Rn(o ? Mn(v, 240) : Mn(c, 210)), b = Gn(e), x = n.resultTitle, S = o ? null : {
		id: "ergebnis",
		title: x,
		body: Rn(Fn(c))
	}, C = Jn(n, i, {
		task: Rn(s),
		result: S,
		facts: b,
		focus: Rn(v),
		interim: o,
		digest: o ? Ln(a) : null,
		evidence: f.length ? {
			id: "belege",
			title: "Was belegt ist",
			body: f.join(" ")
		} : null,
		note: r.note ? {
			id: "notiz",
			title: "Zusatz aus dem Büro",
			body: r.note
		} : null
	}).filter(Boolean);
	return {
		jobId: e.id || "",
		compressionId: a?.id || null,
		kind: o ? "compression" : "job",
		compression: a,
		role: e.role || "agent",
		name: h,
		profileId: n.id,
		profile: n,
		layout: n.layout,
		aspect: n.aspect,
		priority: n.priority,
		voice: n.voice,
		stamp: o ? Wn(g) : wn(n, e, l, m),
		hasSubstance: o ? a.hasSubstance === !0 : !1,
		substanceReasons: g,
		paperLabel: o ? "Zwischenbericht" : n.paperLabel,
		accent: Oe(e.role || "agent"),
		roleTitle: n.roleTitle || n.aspect,
		perspective: n.perspective || n.aspect,
		image: n.image || "",
		avatarRole: n.portraitRole || e.role || "agent",
		portrait: De(n.portraitRole || e.role || "agent"),
		kicker: n.kicker,
		title: Vn(e),
		substitute: s,
		lead: _,
		quote: y,
		status: l,
		statusLabel: o ? Wn(g) : On(e),
		statusTone: u,
		facts: b,
		evidence: f,
		issues: p,
		note: r.note,
		settings: i,
		sections: C,
		finishedAt: e.finishedAt || null,
		createdAt: e.createdAt || null,
		model: e.model || "",
		job: e
	};
}
function Xn(e) {
	if (!e) return "";
	let t = [`${e.name} · ${e.roleTitle || e.aspect}`, e.perspective && e.perspective !== e.roleTitle ? `Blick: ${e.perspective}` : ""].filter(Boolean), n = [
		`${e.kicker}: ${e.title}`,
		...t,
		"",
		e.lead
	];
	for (let t of e.sections || []) {
		n.push("", t.title), t.body && n.push(t.body);
		for (let e of t.bullets || []) n.push("• " + e);
		for (let e of t.facts || []) n.push(`• ${e.label}: ${e.value}`);
	}
	return e.note && n.push("", "Zusatz aus dem Büro", e.note), n.join("\n").trim();
}
function Zn(e = !0) {
	if (!e) return !1;
	let t = globalThis.AudioContext || globalThis.webkitAudioContext;
	if (typeof t != "function") return !1;
	try {
		let e = new t(), n = e.currentTime, r = e.createGain();
		return r.gain.setValueAtTime(1e-4, n), r.gain.exponentialRampToValueAtTime(.11, n + .025), r.gain.exponentialRampToValueAtTime(1e-4, n + 1.05), r.connect(e.destination), [
			523.25,
			659.25,
			783.99
		].forEach((t, i) => {
			let a = e.createOscillator(), o = e.createGain(), s = n + i * .14;
			a.type = "sine", a.frequency.setValueAtTime(t, s), o.gain.setValueAtTime(1e-4, s), o.gain.exponentialRampToValueAtTime(.8, s + .02), o.gain.exponentialRampToValueAtTime(1e-4, s + .55), a.connect(o), o.connect(r), a.start(s), a.stop(s + .6);
		}), e.state === "suspended" && e.resume().catch(() => {}), globalThis.setTimeout?.(() => {
			try {
				e.close();
			} catch {}
		}, 1600), !0;
	} catch {
		return !1;
	}
}
// factory/web/ReportShelf.jsx
function Qn(e, t = 42) {
	let n = String(e || "").replace(/\s+/g, " ").trim();
	return n.length > t ? n.slice(0, t - 1).replace(/\s+\S*$/, "") + "…" : n;
}
function $n({ store: e }) {
	let t = H(e, e.selectors.reportArchive);
	return t.length ? /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "report-shelf",
		id: "report-shelf",
		"aria-label": "Werk- und Zwischenberichte im Büro",
		children: [/* @__PURE__ */ (0, U.jsxs)("div", {
			className: "report-shelf-head",
			children: [
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "report-shelf-dot",
					"aria-hidden": "true"
				}),
				/* @__PURE__ */ (0, U.jsx)("b", { children: "Berichte" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "im Büro" }),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "report-shelf-hint",
					children: "bei Entscheidung, Befund, Hindernis, Prüfung oder Abnahme"
				})
			]
		}), /* @__PURE__ */ (0, U.jsx)("div", {
			className: "report-shelf-list",
			children: t.map((t) => {
				let n = Cn(t.role || "agent"), r = t.agentName || n.name;
				return /* @__PURE__ */ (0, U.jsxs)("button", {
					type: "button",
					className: `report-shelf-card is-${t.statusTone || "ok"}`,
					onClick: () => e.openArchivedReport(t.id),
					title: `${r} · ${t.title} · ${t.statusLabel || ""}`,
					children: [/* @__PURE__ */ (0, U.jsx)(hn, {
						role: t.portraitRole || n.portraitRole || t.role || "agent",
						size: 26
					}), /* @__PURE__ */ (0, U.jsxs)("span", {
						className: "report-shelf-copy",
						children: [/* @__PURE__ */ (0, U.jsx)("b", { children: Qn(t.title, 46) }), /* @__PURE__ */ (0, U.jsxs)("small", { children: [
							r,
							" · ",
							t.statusLabel || (t.kind === "compression" ? "Zwischenbericht" : "Bericht")
						] })]
					})]
				}, t.id);
			})
		})]
	}) : null;
}
// factory/web/ChatComposer.jsx
var er = V("orchestrator");
function tr({ store: e, isOrch: t, roles: n, jobs: r, sessions: i, selectedSessionId: a, selectedWorkspace: o, projectLabel: s, workspaces: c, intakePreview: l }) {
	let [u, d] = (0, _.useState)(""), [f, p] = (0, _.useState)(""), [m, h] = (0, _.useState)("orchestrator"), [g, v] = (0, _.useState)(!1), [y, b] = (0, _.useState)(!1), x = (0, _.useRef)(!1), S = t && n.includes("orchestrator") ? ["orchestrator"] : n;
	(0, _.useEffect)(() => {
		S.includes(m) || (S.includes("orchestrator") ? h("orchestrator") : S.length && h(S[0]));
	}, [S, m]);
	let C = tt(u, f);
	(0, _.useEffect)(() => {
		t && e.previewIntake?.(C);
	}, [
		t,
		C,
		e
	]), (0, _.useEffect)(() => {
		d(""), p("");
	}, [a]);
	let w = i.find((e) => e.id === a), T = t ? Xe(r, a) : null, E = l?.text === C ? l.lane : void 0, D = t ? $e({
		lane: E,
		live: !!T
	}) : "Einreihen", O = t ? et(E, er) : "", k = c.filter((e) => e.available), A = [...new Set(i.map((e) => String(e.project || "").trim()).filter(Boolean))];
	return /* @__PURE__ */ (0, U.jsxs)("form", {
		id: "jobform",
		className: g ? "expanded" : "",
		onSubmit: async (n) => {
			if (n.preventDefault(), !x.current) {
				if (!u.trim()) e.showToast("Auftrag fehlt"), document.getElementById("task")?.focus();
				else {
					x.current = !0, b(!0);
					try {
						if (t) {
							let t = await e.sendOrchestratorChat(C);
							if (t?.lane === "chat" && e.setRailTab?.("chat"), !t) return;
						} else if (!await e.submitJob({
							role: m,
							task: u,
							context: f
						})) return;
						d(""), p("");
					} catch (t) {
						e.showToast("Fehler: " + t.message);
					} finally {
						x.current = !1, b(!1);
					}
				}
			}
		},
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "crow",
				children: [
					/* @__PURE__ */ (0, U.jsx)("input", {
						id: "task",
						placeholder: t ? T ? "Nachricht an den laufenden Orchestrator …" : E === "chat" ? `Frage an ${er} …` : E === "quick" ? `Auftrag an ${er} …` : E === "mission" ? `Mission für ${er} …` : "Auftrag, Frage oder Mission …" : "Schnellauftrag — / fokussiert",
						autoComplete: "off",
						required: !0,
						value: u,
						onChange: (e) => d(e.target.value)
					}),
					/* @__PURE__ */ (0, U.jsx)("button", {
						className: "primary",
						type: "submit",
						disabled: y,
						"aria-busy": y ? "true" : "false",
						title: t ? T ? "Sendet eine Nachricht an den laufenden Orchestrator." : `${er} entscheidet: Direktantwort, einzelner Job oder Mission.` : "Reiht einen einzelnen Job ein.",
						children: D
					}),
					/* @__PURE__ */ (0, U.jsx)("button", {
						className: "ghost more",
						type: "button",
						id: "composer-more",
						"aria-expanded": g ? "true" : "false",
						"aria-controls": "jobform",
						onClick: () => v((e) => !e),
						children: g ? "Weniger" : "Optionen"
					})
				]
			}),
			t ? /* @__PURE__ */ (0, U.jsx)("div", {
				className: "crow-secondary",
				children: /* @__PURE__ */ (0, U.jsx)("span", {
					className: "dock-mode",
					children: T ? "Laufende Mission · Sendet an den Orchestrator" : O ? `Nächster Schritt: ${O}` : `Neuer Auftrag · ${er} entscheidet, was daraus wird`
				})
			}) : null,
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "cadv",
				children: [
					/* @__PURE__ */ (0, U.jsx)("select", {
						id: "role",
						"aria-label": "Rolle",
						value: m,
						onChange: (e) => h(e.target.value),
						children: S.map((e) => /* @__PURE__ */ (0, U.jsx)("option", {
							value: e,
							children: e
						}, e))
					}),
					/* @__PURE__ */ (0, U.jsxs)("select", {
						id: "session",
						"aria-label": "Kapitel",
						value: a,
						onChange: (t) => e.selectSession(t.target.value),
						children: [/* @__PURE__ */ (0, U.jsx)("option", {
							value: "",
							children: "ohne Kapitel"
						}), i.map((e) => /* @__PURE__ */ (0, U.jsx)("option", {
							value: e.id,
							children: `${e.name}${e.project ? " · " + e.project : ""}${e.workspace ? " · " + e.workspace : ""} (${e.bytes}/${e.budgetBytes} B)${e.state === "active" ? "" : ` · Archiv (${e.daysLeft ?? 0} T)`}`
						}, e.id))]
					}),
					/* @__PURE__ */ (0, U.jsx)("select", {
						id: "workspace",
						"aria-label": "Workspace",
						disabled: !!w,
						value: w ? w.workspace || "" : o,
						onChange: (t) => e.setState({ selectedWorkspace: t.target.value }),
						title: w ? w.workspace ? `Session ist an Workspace ${w.workspace} gebunden.` : "Session hat keinen zusaetzlichen Workspace; Bindung bleibt /project." : k.length ? "Workspace fuer neue Sessions; read-only oder explizit schreibbar je Eintrag. Bestehende Sessions behalten ihre Bindung." : "Kein zusaetzlicher Workspace konfiguriert; neue Sessions laufen gegen /project.",
						children: c.length ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("option", {
							value: "",
							children: "— Standard /project —"
						}), c.map((e) => /* @__PURE__ */ (0, U.jsx)("option", {
							value: e.id,
							disabled: !e.available,
							children: `${e.label}${e.readOnly ? " · read-only" : " · schreibbar"}${e.available ? "" : " · nicht verfügbar"}`
						}, e.id))] }) : /* @__PURE__ */ (0, U.jsx)("option", {
							value: "",
							disabled: !0,
							children: "kein zusätzlicher Workspace konfiguriert"
						})
					}),
					/* @__PURE__ */ (0, U.jsx)("input", {
						id: "project",
						list: "project-list",
						placeholder: "Projekt / Label",
						autoComplete: "off",
						title: "Projektlabel fuer die Session; der Workspace wird oben ausgewaehlt (ohne Auswahl /project).",
						value: s,
						onChange: (t) => e.setState({ projectLabel: t.target.value })
					}),
					/* @__PURE__ */ (0, U.jsx)("datalist", {
						id: "project-list",
						children: A.map((e) => /* @__PURE__ */ (0, U.jsx)("option", { value: e }, e))
					}),
					/* @__PURE__ */ (0, U.jsx)("input", {
						id: "context",
						placeholder: "Kontextrahmen (optional)",
						autoComplete: "off",
						value: f,
						onChange: (e) => p(e.target.value)
					}),
					/* @__PURE__ */ (0, U.jsx)("button", {
						className: "ghost",
						type: "button",
						id: "new-session",
						onClick: () => {
							e.setMonitorTab("sessions"), requestAnimationFrame(() => {
								let e = document.getElementById("chat-name");
								e?.focus(), e?.scrollIntoView?.({ block: "nearest" });
							});
						},
						children: "Kapitel"
					}),
					/* @__PURE__ */ (0, U.jsx)("button", {
						className: "ghost",
						type: "button",
						id: "close-session",
						onClick: async () => {
							if (!a) {
								e.showToast("Kein Kapitel ausgewählt");
								return;
							}
							let t = Number(w?.retentionDays) || 30;
							if (globalThis.confirm?.(`Kapitel archivieren? Es bleibt ${t} Tage wiederherstellbar; die Notizen bleiben erhalten.`)) try {
								await e.closeActiveSession();
							} catch (t) {
								e.showToast("Fehler: " + t.message);
							}
						},
						children: "Archivieren"
					}),
					/* @__PURE__ */ (0, U.jsx)("button", {
						className: "ghost",
						type: "button",
						id: "swarm",
						disabled: y,
						onClick: async () => {
							if (!x.current) {
								if (!u.trim()) e.showToast("Ziel in das Auftragsfeld schreiben"), document.getElementById("task")?.focus();
								else {
									x.current = !0, b(!0);
									try {
										await e.startSwarm({
											goal: u,
											role: m || (t ? "orchestrator" : "")
										}) && d("");
									} catch (t) {
										e.showToast("Fehler: " + t.message);
									} finally {
										x.current = !1, b(!1);
									}
								}
							}
						},
						children: "Schwarm"
					}),
					/* @__PURE__ */ (0, U.jsx)("button", {
						className: "ghost",
						type: "button",
						id: "hierarchy",
						disabled: y,
						title: "Startet bewusst eine zweite Mission — auch während eine läuft.",
						onClick: async () => {
							if (x.current) return;
							let t = tt(u, f);
							if (!t) e.showToast("Ziel in das Auftragsfeld schreiben"), document.getElementById("task")?.focus();
							else if (!T || globalThis.confirm?.("In dieser Session läuft bereits ein Orchestrator. Trotzdem eine zweite Mission starten?")) {
								x.current = !0, b(!0);
								try {
									await e.startMission({ goal: t }) && (d(""), p(""));
								} catch (t) {
									e.showToast("Fehler: " + t.message);
								} finally {
									x.current = !1, b(!1);
								}
							}
						},
						children: "Neue Mission"
					})
				]
			})
		]
	});
}
// factory/web/ApprovalsPanel.jsx
function nr({ store: e, selectedSessionId: t, scopeAll: n }) {
	let [r, i] = (0, _.useState)({
		pending: [],
		grants: [],
		contracts: []
	}), a = async () => {
		if (!t || n) i({
			pending: [],
			grants: [],
			contracts: []
		});
		else try {
			let n = "?sessionId=" + encodeURIComponent(t), [r, a] = await Promise.all([e.api("/api/permissions" + n).catch(() => ({
				pending: [],
				grants: []
			})), e.api("/api/contract-requests" + n).catch(() => ({ requests: [] }))]);
			i({
				pending: r.pending || [],
				grants: r.grants || [],
				contracts: (a.requests || []).filter((e) => e.status === "pending")
			});
		} catch {}
	};
	(0, _.useEffect)(() => {
		if (a(), !t) return;
		let e = setInterval(() => {
			a();
		}, 6e3);
		return () => clearInterval(e);
	}, [t, n]);
	let o = async (t, n, r = "once") => {
		try {
			await e.api("/api/permissions/" + encodeURIComponent(t) + "/decision", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					decision: n,
					scope: r
				})
			}), e.showToast(n === "allow" ? r === "always" ? "dauerhaft erlaubt" : "einmal erlaubt" : "abgelehnt"), await a();
		} catch (t) {
			e.showToast("Freigabe fehlgeschlagen: " + t.message);
		}
	}, s = async (t, n) => {
		try {
			await e.api("/api/contract-requests/" + encodeURIComponent(t) + "/decision", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ decision: n })
			}), e.showToast(n === "allow" ? "Arbeitsregel angepasst" : "Anpassung abgelehnt"), await e.refreshAll(), await a();
		} catch (t) {
			e.showToast("Entscheidung fehlgeschlagen: " + t.message);
		}
	};
	return n || !r.pending.length && !r.contracts.length ? null : /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "orch-approvals",
		children: [r.pending.map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "orch-approval",
			children: [
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "orch-approval-head",
					children: [/* @__PURE__ */ (0, U.jsx)("b", { children: "Zugriff nötig" }), /* @__PURE__ */ (0, U.jsxs)("span", { children: [
						e.workspace || "/project",
						" · ",
						e.commandKey
					] })]
				}),
				/* @__PURE__ */ (0, U.jsx)("p", { children: e.reason || "Ich brauche diesen Befehl, um den nächsten Schritt auszuführen." }),
				/* @__PURE__ */ (0, U.jsxs)("details", { children: [/* @__PURE__ */ (0, U.jsx)("summary", { children: "Befehl anzeigen" }), /* @__PURE__ */ (0, U.jsx)("code", { children: e.command })] }),
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "orch-approval-actions",
					children: [
						/* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							className: "primary",
							onClick: () => o(e.id, "allow", "once"),
							children: "Einmal erlauben"
						}),
						/* @__PURE__ */ (0, U.jsxs)("button", {
							type: "button",
							onClick: () => o(e.id, "allow", "always"),
							children: ["Dauerhaft für ", e.commandKey]
						}),
						/* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							className: "danger",
							onClick: () => o(e.id, "deny"),
							children: "Ablehnen"
						})
					]
				})
			]
		}, e.id)), r.contracts.map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "orch-approval is-contract",
			children: [
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "orch-approval-head",
					children: [/* @__PURE__ */ (0, U.jsx)("b", { children: "Arbeitsregel anpassen?" }), /* @__PURE__ */ (0, U.jsx)("span", { children: e.impact?.workShape || "Mission" })]
				}),
				/* @__PURE__ */ (0, U.jsx)("p", { children: e.reason }),
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "orch-approval-actions",
					children: [/* @__PURE__ */ (0, U.jsx)("button", {
						type: "button",
						className: "primary",
						onClick: () => s(e.id, "allow"),
						children: "Anpassung erlauben"
					}), /* @__PURE__ */ (0, U.jsx)("button", {
						type: "button",
						className: "danger",
						onClick: () => s(e.id, "deny"),
						children: "Ablehnen"
					})]
				})
			]
		}, e.id))]
	});
}
// factory/web/OrchestratorChatPanel.jsx
var rr = V("orchestrator"), ir = [
	"Status & offene Aufgaben im Projekt zusammenfassen",
	"Codebase auf Risiken prüfen und Review delegieren",
	"Nächsten Umsetzungsschritt planen und verteilen"
];
function ar(e) {
	let t = String(e || "");
	return t.length >= 16 ? t.slice(11, 16) : "jetzt";
}
function or({ store: e }) {
	let { jobs: t, missions: n, events: r, recentEvents: i, sessions: a, selectedSessionId: o, optimisticChat: s, progression: c } = H(e, e.selectors.orchestratorChat), { activeRailTab: l } = H(e, e.selectors.layout), { entryMode: u, roles: d, workspaces: f, selectedWorkspace: p, projectLabel: m, intakePreview: h } = H(e, e.selectors.composer), [g, v] = (0, _.useState)(!1), [y, b] = (0, _.useState)(!1), [x, S] = (0, _.useState)(null), [C, w] = (0, _.useState)(!1), [T, E] = (0, _.useState)(0), D = (0, _.useRef)(null), O = (0, _.useRef)(!0), k = (0, _.useRef)(0), A = (0, _.useRef)(""), j = y && x === null && !C, M = a.find((e) => e.id === o) || null, ee = y ? "" : o, te = y ? x || [] : t, N = (0, _.useMemo)(() => ee ? te.filter((e) => e.sessionId === ee) : te, [te, ee]), P = (0, _.useMemo)(() => new Set(N.map((e) => e.id)), [N]), F = (e, t) => !ee || t && String(t) === ee ? !0 : !!(e && P.has(e)), ne = (0, _.useMemo)(() => N.filter((e) => e.role === "orchestrator" && String(e.jobKind || "work") !== "skill_outjob"), [N]), re = (0, _.useMemo)(() => N.filter((e) => e.role !== "orchestrator" && !e.parentId && String(e.jobKind || "work") !== "skill_outjob"), [N]), ie = (0, _.useMemo)(() => ne.slice(0, 14).reverse(), [ne]), ae = (0, _.useMemo)(() => re.slice(0, 8).reverse(), [re]), I = (0, _.useMemo)(() => Xe(N, ee, { allowAny: y }), [
		N,
		y,
		ee
	]), oe = !y && o && n?.current && n.current.sessionId === o ? n.current : null, se = (0, _.useMemo)(() => {
		if (j) return [];
		let e = /* @__PURE__ */ new Map();
		for (let t of N) Ye.has(t.state) && String(t.jobKind || "work") !== "skill_outjob" && (e.has(t.role) || e.set(t.role, t));
		return [...e.values()].slice(0, 6);
	}, [N, j]), ce = (0, _.useMemo)(() => {
		if (y) return {
			pct: 0,
			label: I ? "Aktiv" : "Gesamtansicht",
			goal: "Gesamtansicht über alle Sessions — nur lesend. Für Aufträge eine Session wählen."
		};
		if (!o) return {
			pct: 0,
			label: "Gesamtansicht",
			goal: "Keine Session gewählt — Fragen laufen direkt, Aufträge legen eine Session an."
		};
		if (!oe) return {
			pct: 0,
			label: "Bereit",
			goal: `Direktkanal zu ${rr} bereit — Auftrag oder Frage senden.`
		};
		let e = oe.stages || [], t = e.filter((e) => e.state === "complete").length, n = e.some((e) => e.state === "running"), r = e.length ? Math.round((t + (n ? .5 : 0)) / e.length * 100) : oe.state === "complete" ? 100 : 18, i = oe.state === "blocked" ? "Blockiert" : oe.state === "complete" ? "Fertig" : "Aktiv";
		return {
			pct: Math.max(0, Math.min(100, r)),
			label: i,
			goal: String(oe.goal || "").replace(/\s+/g, " ").trim() || "Mission aktiv"
		};
	}, [
		oe,
		y,
		I,
		o
	]), le = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Map();
		for (let t of N) {
			if (!t.parentId || String(t.jobKind || "work") === "skill_outjob") continue;
			let n = e.get(t.parentId) || [];
			n.push(t), e.set(t.parentId, n);
		}
		return e;
	}, [N]), L = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Map();
		for (let t of N) String(t.jobKind || "work") === "skill_outjob" && t.sourceJobId && (e.has(t.sourceJobId) || e.set(t.sourceJobId, t));
		return e;
	}, [N]), ue = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Map();
		for (let t of c?.recentImpulses || []) F(t?.jobId, t?.sessionId) && t?.jobId && !e.has(t.jobId) && e.set(t.jobId, t);
		for (let t of [...i, ...r]) {
			if (!String(t?.type || "").startsWith("skill.") || t.type === "skill.activated" || t.type === "skill.outjob.start" || t.type === "skill.outjob.queued") continue;
			let n = t.payload && typeof t.payload == "object" ? t.payload : t;
			F(n.jobId, n.sessionId || t.sessionId) && n.jobId && n.summary && !e.has(n.jobId) && e.set(n.jobId, {
				jobId: n.jobId,
				summary: n.summary,
				action: t.type.replace("skill.", ""),
				skillName: n.skillName
			});
		}
		return e;
	}, [
		c,
		i,
		r,
		ee,
		P
	]), de = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Map();
		for (let t of N) Array.isArray(t.activatedSkills) && t.activatedSkills.length && e.set(t.id, t.activatedSkills);
		for (let t of [...i, ...r]) {
			if (t?.type !== "skill.activated") continue;
			let n = t.payload && typeof t.payload == "object" ? t.payload : t;
			if (!F(n.jobId, n.sessionId || t.sessionId) || !n.jobId || !n.skillName) continue;
			let r = e.get(n.jobId) || [];
			r.some((e) => e.skillName === n.skillName) || e.set(n.jobId, [...r, n]);
		}
		return e;
	}, [
		N,
		i,
		r,
		ee,
		P
	]), fe = (0, _.useMemo)(() => {
		let e = [], t = /* @__PURE__ */ new Set();
		for (let n of ie) {
			let r = n.createdAt || "", i = String(n.task || "").trim();
			i && (t.add(i.toLowerCase()), e.push({
				id: `u-${n.id}`,
				who: "user",
				text: i,
				time: ar(r),
				sortKey: r || n.id,
				jobId: n.id
			}));
			let a = le.get(n.id) || [], o = Ye.has(n.state), s = String(n.resultPreview || n.contract?.summary || n.error || (o ? "Koordiniert den Auftrag." : "Kein Ergebnisbericht.")).trim(), c = o ? null : ue.get(n.id) || null, l = L.get(n.id) || null, u = de.get(n.id) || [];
			e.push({
				id: `k-${n.id}`,
				who: "orchestrator",
				role: "orchestrator",
				authorName: rr,
				authorRole: "Orchestrator",
				tag: tn(n).label,
				text: s,
				learningNote: c?.summary || (l?.state === "running" ? "⚒ Skill-Schmiede Outjob läuft…" : null),
				activatedSkills: u,
				state: n.state || "queued",
				exit: n.exit,
				time: ar(n.finishedAt || n.createdAt),
				sortKey: (n.finishedAt || r || n.id) + "~1",
				jobId: n.id
			});
			for (let t of a.slice(0, 4)) {
				let r = vt(t.role), i = String(t.resultPreview || t.contract?.summary || t.error || (Ye.has(t.state) ? "Noch kein Zwischenbericht." : "Ohne Ergebnisbericht.")).trim(), a = t.state === "complete" && ue.get(t.id) || null, o = L.get(t.id) || null, s = de.get(t.id) || [];
				e.push({
					id: `c-${t.id}`,
					who: "agent",
					role: t.role,
					authorName: r.name,
					authorRole: r.role,
					tag: tn(t).label,
					text: i,
					learningNote: a?.summary || (o?.state === "running" ? "⚒ Skill-Schmiede Outjob läuft…" : null),
					activatedSkills: s,
					state: t.state || "queued",
					time: ar(t.finishedAt || t.createdAt),
					sortKey: (t.finishedAt || t.createdAt || n.id) + "~2",
					jobId: t.id
				});
			}
		}
		for (let t of ae) {
			let n = vt(t.role), r = t.state === "complete" && ue.get(t.id) || null, i = L.get(t.id) || null, a = de.get(t.id) || [];
			e.push({
				id: `s-${t.id}`,
				who: "agent",
				role: t.role,
				authorName: n.name,
				authorRole: n.role,
				tag: tn(t).label,
				text: String(t.resultPreview || t.contract?.summary || t.error || t.task || "Auftrag").trim(),
				learningNote: r?.summary || (i?.state === "running" ? "⚒ Skill-Schmiede Outjob läuft…" : null),
				activatedSkills: a,
				state: t.state || "queued",
				time: ar(t.finishedAt || t.createdAt),
				sortKey: (t.finishedAt || t.createdAt || t.id) + "~1",
				jobId: t.id
			});
		}
		let n = [...i, ...r], a = /* @__PURE__ */ new Set();
		for (let r of n) {
			if (!r || a.has(r.id)) continue;
			a.add(r.id);
			let n = String(r.type || ""), i = r.payload && typeof r.payload == "object" ? r.payload : r;
			if ((n !== "user.message" || F(i.jobId || r.jobId || null, i.sessionId || r.sessionId)) && n === "user.message" && (i.body || i.message || i.text)) {
				let n = String(i.body || i.message || i.text).trim();
				if (!n || t.has(n.toLowerCase())) continue;
				t.add(n.toLowerCase()), e.push({
					id: `ev-u-${r.id}`,
					who: "user",
					text: n,
					time: ar(r.t),
					sortKey: r.t || String(r.id),
					jobId: r.jobId || i.jobId || null
				});
			}
		}
		let o = oe?.reports || [];
		for (let t of o.slice(-6)) t?.body && e.push({
			id: `rep-${t.id || t.createdAt || t.stage}`,
			who: "orchestrator",
			role: "orchestrator",
			authorName: rr,
			authorRole: "Orchestrator",
			text: t.body,
			tag: t.stage ? `Stufe ${t.stage}` : "Bericht",
			state: "running",
			time: ar(t.createdAt),
			sortKey: t.createdAt || ""
		});
		let l = /* @__PURE__ */ new Set(), u = (t) => {
			if (!t || !t.dialogue || !F(t.jobId || t.refId || null, t.sessionId)) return;
			let n = `${t.jobId || t.refId || ""}:${t.patternKey || ""}:${t.xpDelta || 0}`;
			if (l.has(n)) return;
			l.add(n);
			let r = Number(t.xpDelta || 0) < 0, i = vt(t.role || "editor"), a = r ? "orchestrator" : t.role || "orchestrator", o = vt(a);
			e.push({
				id: `xpd-${t.id || n}`,
				who: a === "orchestrator" ? "orchestrator" : "agent",
				role: a,
				authorName: r ? rr : i.name,
				authorRole: r ? `Rüge an ${i.name}` : o.role,
				tag: r ? `${t.xpDelta} XP` : `+${t.xpDelta} Bonus-XP`,
				text: t.dialogue,
				xpKind: r ? "penalty" : "bonus",
				xpTech: `${t.patternLabel || t.patternKey || "Muster"}${t.streak ? ` · Serie ×${t.streak}` : ""}`,
				time: ar(t.createdAt),
				sortKey: (t.createdAt || "zzzz") + "~3",
				jobId: t.jobId || t.refId || null
			});
		};
		for (let e of c?.recentDialogues || []) u(e);
		for (let t of [...i, ...r]) {
			let n = String(t?.type || "");
			if (n === "progression.xp_penalty" || n === "progression.xp_bonus") {
				let e = t.payload && typeof t.payload == "object" ? t.payload : t;
				u({
					id: `ev-${t.id}`,
					role: e.role,
					xpDelta: e.xpDelta,
					dialogue: e.dialogue || e.summary,
					patternKey: e.patternKey,
					patternLabel: e.patternLabel,
					streak: e.streak,
					jobId: e.jobId || t.jobId,
					sessionId: e.sessionId || t.sessionId || null,
					createdAt: t.t
				});
			} else if (n === "skill.escalated" || n === "skill.forgotten") {
				let r = t.payload && typeof t.payload == "object" ? t.payload : t;
				if (!F(r.jobId || t.jobId || null, r.sessionId || t.sessionId)) continue;
				let i = vt(r.role || "editor"), a = n === "skill.forgotten";
				e.push({
					id: `ske-${t.id}`,
					who: a ? "orchestrator" : "agent",
					role: a ? "orchestrator" : r.role || "editor",
					authorName: a ? rr : i.name,
					authorRole: a ? `Skill-Prüfung · ${i.name}` : i.role,
					tag: a ? "Skill vergessen" : "Skill-Eskalation",
					text: r.summary || `${i.name}: ${r.skillName || "Skill"}`,
					xpKind: a ? "penalty" : "bonus",
					time: ar(t.t),
					sortKey: (t.t || "zzzz") + "~4",
					jobId: r.jobId || t.jobId || null
				});
			}
		}
		for (let n of y ? [] : s) n?.body && (n.who === "orchestrator" ? e.push({
			id: n.id,
			who: "orchestrator",
			role: "orchestrator",
			authorName: rr,
			authorRole: "Orchestrator",
			tag: "Direkt",
			text: n.body,
			state: "complete",
			time: ar(n.createdAt),
			sortKey: n.createdAt || "zzzz"
		}) : n.status === "sent" && t.has(n.body.toLowerCase()) || e.push({
			id: n.id,
			who: "user",
			text: n.body,
			time: ar(n.createdAt),
			sortKey: n.createdAt || "zzzz",
			pending: n.status === "sending",
			error: n.error || null
		}));
		return e.sort((e, t) => String(e.sortKey).localeCompare(String(t.sortKey)));
	}, [
		ie,
		ae,
		le,
		L,
		de,
		i,
		r,
		oe,
		s,
		ue,
		c,
		ee,
		P,
		y
	]), R = y && !!o, z = () => {
		let e = D.current;
		e && (e.scrollTop = e.scrollHeight, O.current = !0, E(0));
	}, pe = () => {
		let e = it(D.current);
		O.current = e, e && E(0);
	};
	(0, _.useEffect)(() => {
		let e = D.current;
		if (!e) return;
		let t = `${o}|${y}`, n = k.current, r = A.current !== t;
		if (A.current = t, k.current = fe.length, r) {
			O.current = !0, E(0), e.scrollTop = e.scrollHeight;
			return;
		}
		if (fe.length <= n) return;
		let i = fe.length - n;
		O.current ? e.scrollTop = e.scrollHeight : E((e) => at(e, i));
	}, [
		fe.length,
		o,
		y
	]), (0, _.useEffect)(() => {
		b(!1), E(0);
	}, [o]), (0, _.useEffect)(() => {
		if (!y) {
			S(null), w(!1);
			return;
		}
		let t = !0, n = () => {
			e.api("/api/status").then((e) => {
				t && (S(Array.isArray(e?.jobs) ? e.jobs : []), w(!1));
			}).catch(() => {
				t && w(!0);
			});
		};
		n();
		let r = setInterval(n, 5e3);
		return () => {
			t = !1, clearInterval(r);
		};
	}, [y, e]), (0, _.useEffect)(() => {
		l === "chat" && z();
	}, [l]);
	let me = async (t) => {
		let n = String(t || "").trim();
		if (!(!n || g || R)) {
			v(!0);
			try {
				await e.sendOrchestratorChat(composeIntakeText(n));
			} finally {
				v(!1);
			}
		}
	}, he = async () => {
		if (I && !R && globalThis.confirm?.("Laufenden Orchestrator abbrechen?")) try {
			await e.cancelMissionJob(I.id);
		} catch (t) {
			e.showToast("Fehler: " + t.message);
		}
	}, [ge, _e] = (0, _.useState)("");
	(0, _.useEffect)(() => {
		_e("");
	}, [o]);
	let B = u === "orchestrator";
	return /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "panel orch-chat",
		id: "p-orch-chat",
		"aria-label": "Direkt-Chat mit dem Orchestrator",
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "orch-mission-pin",
				children: [
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "orch-pin-top",
						children: [
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: "orch-pin-star",
								"aria-hidden": "true",
								children: "★"
							}),
							/* @__PURE__ */ (0, U.jsx)("h2", {
								className: "orch-pin-title",
								children: oe ? `Mission: ${Xt(oe.scope || oe.goal, 80)}` : `Orchestrator · ${rr}`
							}),
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: "orch-pin-badge" + (oe?.state === "blocked" ? " is-bad" : I ? " is-live" : ""),
								id: "orch-chat-status",
								children: I ? `Aktiv · ${y || !M ? "alle Sessions" : Xt(M.name, 14)}` : ce.label
							}),
							I && !R ? /* @__PURE__ */ (0, U.jsx)("button", {
								className: "ghost orch-stop-btn",
								type: "button",
								onClick: he,
								children: "Stopp"
							}) : null
						]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "orch-pin-goal",
						title: ce.goal,
						children: ["Ziel: ", Xt(ce.goal, 170)]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "orch-scope-line",
						children: [
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: "orch-scope-kicker",
								children: "Bereich"
							}),
							o ? /* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								className: "orch-scope-btn" + (y ? " is-all" : ""),
								onClick: () => b((e) => !e),
								title: y ? "Zurück auf das gewählte Kapitel" : "Alle Sessions anzeigen — lesend, ohne Aufträge zu starten",
								children: y ? "Gesamtansicht · alle Sessions" : `Kapitel · ${Xt(M?.name || "gewählt", 30)}`
							}) : /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("span", {
								className: "orch-scope-static",
								children: "Gesamtansicht · kein Kapitel"
							}), /* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								className: "ghost orch-scope-btn",
								onClick: () => {
									e.setRailTab("monitor"), e.setMonitorTab("sessions");
								},
								children: "Kapitel wählen"
							})] }),
							R ? /* @__PURE__ */ (0, U.jsx)("span", {
								className: "orch-scope-warn",
								children: "nur lesend"
							}) : null,
							y && C ? /* @__PURE__ */ (0, U.jsx)("span", {
								className: "orch-scope-warn",
								children: "Status nicht lesbar — unvollständig"
							}) : null
						]
					}),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "orch-presence",
						"aria-label": "Anwesende Agenten",
						children: se.length ? se.map((e) => {
							let t = vt(e.role);
							return /* @__PURE__ */ (0, U.jsxs)("span", {
								className: "orch-presence-chip",
								title: `${t.name} · ${e.task || e.role}`,
								children: [
									/* @__PURE__ */ (0, U.jsx)(hn, {
										role: e.role,
										size: 20
									}),
									/* @__PURE__ */ (0, U.jsx)("b", { children: t.name }),
									/* @__PURE__ */ (0, U.jsx)("em", { children: tn(e).label })
								]
							}, e.id);
						}) : /* @__PURE__ */ (0, U.jsx)("span", {
							className: "orch-presence-empty",
							children: j ? "Status wird geladen …" : y ? "Keine laufenden Läufe in der Gesamtansicht" : `Büro still · ${rr} wartet auf den nächsten Auftrag`
						})
					}),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "orch-pin-track",
						"aria-label": `Fortschritt ${ce.pct}%`,
						children: /* @__PURE__ */ (0, U.jsx)("i", { style: { width: `${Math.max(oe ? 10 : 0, ce.pct)}%` } })
					})
				]
			}),
			/* @__PURE__ */ (0, U.jsx)($n, { store: e }),
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "orch-feed",
				ref: D,
				id: "orch-feed",
				onScroll: pe,
				children: [
					j ? /* @__PURE__ */ (0, U.jsx)("div", {
						className: "orch-welcome",
						role: "status",
						children: /* @__PURE__ */ (0, U.jsx)("p", {
							className: "orch-welcome-lead",
							children: "Gesamtansicht wird geladen …"
						})
					}) : !fe.length && y ? /* @__PURE__ */ (0, U.jsx)("div", {
						className: "orch-welcome",
						children: /* @__PURE__ */ (0, U.jsxs)("p", {
							className: "orch-welcome-lead",
							children: [
								"Keine geladenen Läufe in der Gesamtansicht. Wähle ein Kapitel, um direkt mit ",
								rr,
								" zu sprechen."
							]
						})
					}) : fe.length ? fe.map((t) => /* @__PURE__ */ (0, U.jsxs)("div", {
						className: `orch-row is-${t.who}${t.xpKind ? ` is-xp-dialogue is-${t.xpKind}` : ""}`,
						children: [/* @__PURE__ */ (0, U.jsx)("div", {
							className: "orch-row-avatar",
							children: t.who === "user" ? /* @__PURE__ */ (0, U.jsx)("span", {
								className: "orch-user-av",
								"aria-hidden": "true",
								children: "Du"
							}) : /* @__PURE__ */ (0, U.jsx)(hn, {
								role: t.role || "orchestrator",
								size: 34
							})
						}), /* @__PURE__ */ (0, U.jsxs)("div", {
							className: "orch-row-main",
							children: [/* @__PURE__ */ (0, U.jsxs)("div", {
								className: "orch-msg-head",
								children: [
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: "orch-msg-author",
										children: t.who === "user" ? "Du" : t.authorName
									}),
									t.authorRole && !vt(t.authorRole) ? /* @__PURE__ */ (0, U.jsxs)("span", {
										className: "orch-msg-subrole",
										children: ["· ", t.authorRole]
									}) : null,
									t.tag ? /* @__PURE__ */ (0, U.jsx)("span", {
										className: "orch-msg-tag",
										children: t.tag
									}) : null,
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: "orch-msg-time",
										children: t.time
									})
								]
							}), /* @__PURE__ */ (0, U.jsxs)("div", {
								className: `orch-bubble is-${t.who}${t.xpKind ? ` is-xp-${t.xpKind}` : ""}`,
								children: [
									/* @__PURE__ */ (0, U.jsx)("div", {
										className: "orch-msg-body",
										children: t.text
									}),
									t.xpTech ? /* @__PURE__ */ (0, U.jsx)("div", {
										className: "orch-xp-callout",
										children: /* @__PURE__ */ (0, U.jsx)("span", {
											className: "orch-xp-tech",
											children: t.xpTech
										})
									}) : null,
									Array.isArray(t.activatedSkills) && t.activatedSkills.length ? /* @__PURE__ */ (0, U.jsxs)("div", {
										className: "orch-skill-activated",
										style: { "--fx-c1": t.activatedSkills[0]?.animationSpec?.primaryColor || "#38bdf8" },
										children: ["⚡ Fähigkeit aktiviert: ", t.activatedSkills.map((e) => `${e.skillName} (Lv.${e.level || 1})`).join(" · ")]
									}) : null,
									t.learningNote ? /* @__PURE__ */ (0, U.jsxs)("div", {
										className: "orch-skill-outcome",
										children: ["✦ ", t.learningNote]
									}) : null,
									t.error ? /* @__PURE__ */ (0, U.jsx)("div", {
										className: "orch-msg-err",
										children: t.error
									}) : null,
									t.jobId && t.who !== "user" ? /* @__PURE__ */ (0, U.jsx)("button", {
										type: "button",
										className: "orch-dossier-link",
										onClick: () => e.openJobDossier(t.jobId, "task").catch(() => {}),
										children: "Akte öffnen"
									}) : null
								]
							})]
						})]
					}, t.id)) : /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "orch-welcome",
						children: [/* @__PURE__ */ (0, U.jsxs)("p", {
							className: "orch-welcome-lead",
							children: [
								"Direktkanal zu ",
								/* @__PURE__ */ (0, U.jsx)("strong", { children: rr }),
								". Eine Frage wird direkt beantwortet, ein kleiner Auftrag geht als einzelner Job raus, und nur echter Strukturbedarf startet eine Mission. ",
								rr,
								" sagt dir, was er daraus macht."
							]
						}), /* @__PURE__ */ (0, U.jsx)("div", {
							className: "orch-starters",
							children: ir.map((e) => /* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								className: "ghost orch-starter",
								disabled: g || R,
								onClick: () => {
									me(e);
								},
								children: e
							}, e))
						})]
					}),
					I ? /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "orch-typing",
						"aria-live": "polite",
						children: [/* @__PURE__ */ (0, U.jsx)("span", { className: "orch-typing-dot" }), /* @__PURE__ */ (0, U.jsx)("span", { children: R ? "Laufende Läufe — die Gesamtansicht ist lesend" : `${rr} arbeitet aktiv — Antworten erscheinen live` })]
					}) : null,
					fe.length > 0 && (ne.length > ie.length || re.length > ae.length) ? /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "orch-feed-note",
						children: [
							"Ausschnitt: ",
							ie.length,
							" von ",
							ne.length,
							" Orchestrator-Läufen",
							re.length ? ` · ${ae.length} von ${re.length} Einzeljobs` : "",
							" ",
							"· ältere sind hier nicht geladen"
						]
					}) : null
				]
			}),
			T > 0 ? /* @__PURE__ */ (0, U.jsxs)("button", {
				type: "button",
				className: "orch-new-messages",
				onClick: z,
				children: [
					"↓ ",
					T,
					" neue ",
					T === 1 ? "Nachricht" : "Nachrichten",
					/* @__PURE__ */ (0, U.jsx)("span", { children: "ans Ende springen" })
				]
			}) : null,
			/* @__PURE__ */ (0, U.jsx)(nr, {
				store: e,
				selectedSessionId: o,
				scopeAll: y
			}),
			y ? null : /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "orch-composer",
				children: [/* @__PURE__ */ (0, U.jsx)(tr, {
					store: e,
					isOrch: B,
					roles: d,
					jobs: t,
					sessions: a,
					selectedSessionId: o,
					selectedWorkspace: p,
					projectLabel: m,
					workspaces: f,
					intakePreview: h
				}), /* @__PURE__ */ (0, U.jsxs)("form", {
					id: "boardform",
					onSubmit: async (t) => {
						t.preventDefault();
						try {
							let t = [...new Set((ge.match(/@([a-z][a-z0-9_-]*)/gi) || []).map((e) => e.slice(1).toLowerCase()))].join(", ");
							await e.postBoard({
								body: ge,
								mentions: t
							}), _e("");
						} catch (t) {
							e.showToast("Fehler: " + t.message);
						}
					},
					children: [/* @__PURE__ */ (0, U.jsx)("input", {
						id: "body",
						placeholder: "Offener Punkt ins Forum",
						autoComplete: "off",
						required: !0,
						value: ge,
						onChange: (e) => _e(e.target.value)
					}), /* @__PURE__ */ (0, U.jsx)("button", {
						type: "submit",
						children: "Posten"
					})]
				})]
			})
		]
	});
}
// factory/shared/ereignis-sprache.mjs
var sr = Object.freeze({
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
}), cr = Object.freeze({
	"legacy-shinon": "orchestrator",
	"legacy-vannon": "main",
	"legacy-lhytaria": "editor",
	"legacy-lillith": "evil-twin",
	"legacy-jenova": "crosscheck",
	kuro: "orchestrator"
});
function lr(e) {
	let t = String(e || "").trim();
	if (!t) return "";
	let n = sr[cr[t.toLowerCase()] || t.toLowerCase()] || t;
	return n.charAt(0).toUpperCase() + n.slice(1);
}
var G = (e, t = "Die Gilde") => lr(e) || t, ur = (e) => typeof e == "string" ? e.replace(/\s+/g, " ").trim() : "", dr = (e, t = 90) => {
	let n = ur(e).replace(/[.!?,;]+$/, "");
	return n ? `„${n.length > t ? `${n.slice(0, t - 1).trimEnd()}…` : n}“` : "";
}, fr = (e) => Array.isArray(e) ? e.length : Math.max(0, Math.trunc(Number(e) || 0)), pr = (e, t, n) => `${fr(e)} ${fr(e) === 1 ? t : n}`, mr = (e, t, n) => `${fr(e)} ${fr(e) === 1 ? t : n}`, hr = (e) => fr(e) === 1 ? "ist" : "sind", gr = Object.freeze({
	queue_wait: "Warten auf einen freien Platz",
	provider_call: "Anfrage an das Modell",
	validation: "Prüfung des Ergebnisses",
	contract: "Prüfung der vereinbarten Form",
	tool: "Werkzeugeinsatz",
	edit: "Änderung an der Arbeit",
	review: "Gegenprüfung",
	handoff: "Übergabe an die nächste Rolle"
}), _r = (e) => gr[String(e || "")] || "ein Arbeitsschritt", vr = Object.freeze({
	read_file: "ein Lesewerkzeug",
	write_file: "ein Schreibwerkzeug",
	edit_file: "ein Schreibwerkzeug",
	list_files: "ein Suchwerkzeug",
	search: "ein Suchwerkzeug",
	run_test: "den Prüfstand",
	bash: "das Terminal",
	glob: "ein Suchwerkzeug",
	grep: "ein Suchwerkzeug"
}), yr = (e) => vr[String(e || "")] || "ein Werkzeug", br = Object.freeze({
	3: ["kein Platz für den Auftrag frei war", "Warte auf einen freien Platz oder gib der Rolle mehr Raum."],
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
}), xr = (e) => {
	let t = br[Number(e.exit)];
	if (t) return {
		reason: t[0],
		next: t[1]
	};
	let n = ur(e.status);
	return n === "complete" || n === "done" ? {
		reason: "",
		next: ""
	} : n === "blocked" ? {
		reason: "die Rolle gesperrt ist",
		next: "Öffne die Rolle, dann darf der Auftrag starten."
	} : n === "cancelled" ? {
		reason: "der Lauf abgebrochen wurde",
		next: ""
	} : {
		reason: "",
		next: ""
	};
}, Sr = Object.freeze({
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
}), Cr = (e) => Sr[String(e || "")] || "", wr = (e) => {
	let t = ur(e.type) || ur(e.quelle);
	return t.startsWith("board.") ? "im Forum eine Antwort eingetroffen ist" : t.startsWith("job.") ? "eine zugewiesene Arbeit beendet wurde" : t.startsWith("input.") || t.startsWith("user.") ? "du eine Nachricht geschickt hast" : "eine neue Meldung eingetroffen ist";
}, Tr = [
	{
		test: (e) => e === "job.queued" || e === "job.added",
		say: (e) => ({
			was: `Ein Auftrag für ${G(e.role)} ist eingegangen und wartet auf einen freien Platz.`,
			warum: "Erst wenn Arbeit frei wird, beginnt die Rolle."
		})
	},
	{
		test: (e) => e === "job.start" || e === "job.claim" || e === "agent.run",
		say: (e) => ({ was: `${G(e.role)} hat den Auftrag übernommen und arbeitet daran.` })
	},
	{
		test: (e) => e === "job.worktree",
		say: (e) => ({
			was: e.worktree ? `${G(e.role)} arbeitet im Fabrik-Arbeitsbaum ${e.worktree}.` : `${G(e.role)} hat keinen Fabrik-Arbeitsbaum; Schreiben bleibt gesperrt.`,
			warum: "Nur ein Klon der Fabrik ist ein erlaubtes Schreibziel."
		})
	},
	{
		test: (e) => e === "job.waiting",
		say: (e) => ({
			was: `${G(e.role)} pausiert bis zur nächsten Runde.`,
			warum: "Die Rolle sammelt erst die Antworten der anderen ein."
		})
	},
	{
		test: (e) => e === "job.end" || e === "job.finished",
		say: (e) => {
			let t = xr(e);
			return t.reason ? {
				was: `${G(e.role)} hat den Auftrag abgebrochen, weil ${t.reason}.`,
				warum: "Ohne fertigen Auftrag fehlt dieser Schritt im Ergebnis.",
				dann: t.next
			} : { was: `${G(e.role)} hat den Auftrag abgeschlossen und das Ergebnis abgegeben.` };
		}
	},
	{
		test: (e) => e === "job.contract",
		say: (e) => e.ok || e.status === "complete" ? { was: `${G(e.role)} hat ein Ergebnis in der vereinbarten Form abgegeben.` } : {
			was: `${G(e.role)} hat ein Ergebnis abgegeben, das die vereinbarte Form nicht erfüllt.`,
			dann: "Lass die Rolle nachbessern, bevor du das Ergebnis freigibst."
		}
	},
	{
		test: (e) => e === "job.contract_normalized",
		say: (e) => ({ was: `${G(e.role)} hat das Ergebnis in die vereinbarte Form gebracht.` })
	},
	{
		test: (e) => e === "job.evidence_gate",
		say: (e) => e.ok ? { was: `${G(e.role)} hat ${e.eintraege || 0} Beleg(e) mit Datei und Zeile abgegeben; sie stimmen.` } : {
			was: `${G(e.role)} hat einen Beleg angeführt, den der Arbeitsbaum nicht hergibt.`,
			dann: String(e.problem || "Lass die Rolle den Beleg gegen die echte Datei prüfen.")
		}
	},
	{
		test: (e) => e === "job.inbox_delivered",
		say: (e) => ({
			was: `${G(e.role)} hat eine neue Nachricht erhalten.`,
			warum: e.gekuerzt || e.trimmed ? "Sie wurde gekürzt, damit sie in den Auftrag passt." : ""
		})
	},
	{
		test: (e) => e === "job.resume_context",
		say: (e) => ({ was: `${G(e.role)} nimmt die Arbeit nach einer Unterbrechung wieder auf.` })
	},
	{
		test: (e) => e === "job.resume_skipped",
		say: (e) => ({
			was: `${G(e.role)} setzt die frühere Arbeit nicht fort.`,
			warum: "Die Rolle beginnt neu, statt mit altem Stand zu raten."
		})
	},
	{
		test: (e) => e === "job.workspace",
		say: (e) => ({
			was: `${G(e.role)} arbeitet in einem eigenen Bereich.`,
			warum: e.readOnly ? "Der Bereich ist nur lesbar; Änderungen brauchen eine Freigabe." : ""
		})
	},
	{
		test: (e) => e === "job.release",
		say: (e) => ({ was: `${G(e.role)} hat die Arbeit zur Freigabe vorgelegt.` })
	},
	{
		test: (e) => e === "job.priority_changed",
		say: (e) => ({
			was: `Ein Auftrag für ${G(e.role)} wurde in der Reihenfolge nach vorn oder hinten gestellt.`,
			warum: "Die Warteschlange arbeitet ihn jetzt früher oder später ab."
		})
	},
	{
		test: (e) => e === "job.state_refused",
		say: () => ({ was: "Die Fabrik hat einen Wechsel des Zustands abgelehnt, weil die Regel ihn nicht erlaubt." })
	},
	{
		test: (e) => e === "job.outcome_error",
		say: (e) => ({
			was: `${G(e.role)} konnte das Ergebnis nicht festhalten.`,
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
		say: (e) => ({ was: `${G(e.role)} hat das Modell um Rat gefragt.` })
	},
	{
		test: (e) => e === "llm.response" || e === "llm.done",
		say: (e) => ({ was: `${G(e.role)} hat eine Antwort vom Modell erhalten.` })
	},
	{
		test: (e) => e === "llm.fehler",
		say: (e) => ({
			was: `Die Anfrage von ${G(e.role)} an das Modell ist gescheitert.`,
			warum: "Die Fabrik sucht einen anderen Weg, statt den Auftrag zu verlieren."
		})
	},
	{
		test: (e) => e === "llm.transport_fehler",
		say: (e) => ({
			was: `Die Verbindung zum Modell brach bei ${G(e.role)} ab.`,
			warum: "Die Fabrik versucht es erneut."
		})
	},
	{
		test: (e) => e === "llm.finalize",
		say: (e) => ({ was: `${G(e.role)} hat den Austausch mit dem Modell beendet.` })
	},
	{
		test: (e) => e === "tool.call",
		say: (e) => e.ok === !1 ? { was: `${G(e.role)} hat ${yr(e.werkzeug || e.name)} versucht; das Werkzeug hat einen Fehler gemeldet.` } : { was: `${G(e.role)} hat ${yr(e.werkzeug || e.name)} benutzt.` }
	},
	{
		test: (e) => e === "capability.denied",
		say: (e) => ({
			was: `${G(e.role)} wollte ${yr(e.werkzeug || e.tool)}, aber diese Vollmacht fehlt.`,
			dann: "Vergib die Vollmacht, wenn die Rolle sie braucht."
		})
	},
	{
		test: (e) => e === "capability.resolved",
		say: (e) => ({ was: `${G(e.role)} hat ${pr(e.tools, "Vollmacht", "Vollmachten")} für diesen Auftrag erhalten.` })
	},
	{
		test: (e) => e.startsWith("hook."),
		say: (e) => ({
			was: `${G(e.role)} hat gegen eine Sperre gearbeitet; die Fabrik hat die Aktion gestoppt.`,
			warum: "Die Sperre schützt den vereinbarten Rahmen."
		})
	},
	{
		test: (e) => e === "permission.requested",
		say: (e) => ({
			was: `${G(e.role)} braucht deine Freigabe für ${yr(e.commandKey)} und wartet.`,
			dann: "Gib frei oder lehne ab, dann läuft der Auftrag weiter."
		})
	},
	{
		test: (e) => e === "factory.terminal",
		say: (e) => ({ was: `${G(e.role)} hat das Terminal im eigenen Bereich benutzt.` })
	},
	{
		test: (e) => e === "handoff.prepared",
		say: (e) => ({
			was: `${G(e.role)} hat die Übergabe an die nächste Rolle vorbereitet.`,
			warum: fr(e.entries) ? `Sie trägt ${fr(e.entries)} Angaben aus der bisherigen Arbeit.` : ""
		})
	},
	{
		test: (e) => e === "midturn.note",
		say: (e) => ({ was: `${G(e.role)} hat mitten in der Arbeit eine Notiz festgehalten.` })
	},
	{
		test: (e) => e === "routing.pick" || e === "routing.model",
		say: (e) => ({ was: `${G(e.role)} läuft über das gewählte Modell.` })
	},
	{
		test: (e) => e === "routing.fallback" || e === "routing.bound_fallback" || e === "routing.contract_advance",
		say: (e) => ({
			was: `${G(e.role)} musste den Weg wechseln, weil der erste Weg nicht antwortete.`,
			warum: "Der Auftrag läuft weiter, statt zu scheitern."
		})
	},
	{
		test: (e) => e === "routing.contract_retry" || e === "routing.retry_abort",
		say: (e) => ({
			was: `${G(e.role)} hat einen zweiten Versuch bekommen.`,
			warum: "Der erste Versuch hat die vereinbarte Form nicht getroffen."
		})
	},
	{
		test: (e) => e === "routing.key_wait" || e === "routing.rotation",
		say: (e) => ({ was: `${G(e.role)} wartet, bis ein Zugang zum Modell frei wird.` })
	},
	{
		test: (e) => e === "routing.tools_required",
		say: (e) => ({ was: `${G(e.role)} hat die Werkzeuge erhalten, die der Auftrag verlangt.` })
	},
	{
		test: (e) => e === "routing.tools_filtered",
		say: (e) => ({ was: `Die Fabrik hat ${pr(e.verworfen, "Werkzeug", "Werkzeuge")} aus der Auswahl genommen, weil sie nicht zum Auftrag passten.` })
	},
	{
		test: (e) => e === "routing.done",
		say: (e) => ({ was: `${G(e.role)} hat den Modellaufruf abgeschlossen.` })
	},
	{
		test: (e) => e === "routing.score_error",
		say: () => ({ was: "Die Bewertung des Wegs ließ sich nicht speichern; der Lauf blieb davon unberührt." })
	},
	{
		test: (e) => e === "board.post",
		say: (e) => ({ was: `${G(e.author)} hat eine Frage im Forum geöffnet.` })
	},
	{
		test: (e) => e === "board.comment" || e === "board.answered",
		say: (e) => dr(e.body) ? { was: `${G(e.author || e.role)} hat im Forum geantwortet. Der Wortlaut ist ${dr(e.body)}.` } : { was: `${G(e.author || e.role)} hat im Forum geantwortet, ohne einen Text mitzugeben.` }
	},
	{
		test: (e) => e === "board.delivered",
		say: (e) => ({ was: `${G(e.von || e.author)} hat ${G(e.role, "eine Rolle")} eine Frage geschickt.` })
	},
	{
		test: (e) => e === "board.seen" || e === "board.fetch",
		say: (e) => ({ was: `${G(e.role || e.author)} hat die Frage im Forum gelesen.` })
	},
	{
		test: (e) => e === "board.closed",
		say: () => ({ was: "Eine Frage im Forum ist geschlossen." })
	},
	{
		test: (e) => e === "board.midturn",
		say: (e) => ({ was: `${G(e.role)} hat dem Forum eine Zwischenmeldung geschickt.` })
	},
	{
		test: (e) => e === "mission.stage",
		say: (e) => ({ was: `Der Auftrag ist in die Etappe ${_r(e.stage)} gegangen.` })
	},
	{
		test: (e) => e === "mission.complete",
		say: () => ({ was: "Der Auftrag ist abgeschlossen." })
	},
	{
		test: (e) => e === "mission.blocked",
		say: (e) => ({
			was: `Der Auftrag steht, weil ${_r(e.stage)} nicht weitergeht.`,
			dann: "Entscheide den offenen Punkt, sonst bleibt der Auftrag stehen."
		})
	},
	{
		test: (e) => e === "mission.plan",
		say: (e) => ({ was: `Der Auftrag hat einen Plan mit ${pr(e.steps, "Schritt", "Schritten")} erhalten.` })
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
			was: `Die Etappe ${_r(e.stage)} hat die Runtime getragen. Der Plan kam aus Kind-Ergebnis, Mechanik oder fester Folge.`,
			warum: "Delegiert wurde zuerst; den Rest liest die Runtime danach, statt ihn vom Modell im selben Zug zu verlangen."
		})
	},
	{
		test: (e) => e === "mission.plan_missing",
		say: (e) => ({
			was: `Der Auftrag ist ohne lesbaren Plan in die Etappe ${_r(e.stage)} gegangen.`,
			warum: "Die Prüfung trägt die feste Stufenfolge allein, bis ein Plan vorliegt.",
			dann: "Sieh dir die Planung an, wenn der Auftrag hängen bleibt."
		})
	},
	{
		test: (e) => e === "mission.stage_retry",
		say: (e) => ({
			was: `Die Etappe ${_r(e.stage)} startet neu (Versuch ${fr(e.versuch) || 1} von ${fr(e.maxVersuche) || 1}).`,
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
		say: (e) => ({ was: `Der Auftrag wurde überarbeitet; ${fr(e.affected) || fr(e.betroffen)} laufende Arbeiten gelten als überholt.` })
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
		say: (e) => ({ was: `Ein Bericht zur Etappe ${_r(e.stage)} ist eingegangen.` })
	},
	{
		test: (e) => e === "escalation.open",
		say: (e) => ({
			was: "Ein offener Fall wartet auf dich.",
			warum: `${G(e.owner, "Eine Rolle")} führt ihn, entscheiden musst du.`,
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
			was: `Eine Etappe wurde nicht abgehakt, weil ${_r(e.stage)} noch offen ist.`,
			dann: "Schließe die Etappe ab, sonst bleibt der Auftrag an dieser Stelle stehen."
		})
	},
	{
		test: (e) => e === "mission.stage_recovered" || e === "mission.legacy_adopted" || e === "mission.replanned",
		say: (e) => ({ was: `Der Auftrag wurde in der Etappe ${_r(e.stage)} fortgesetzt, ohne neu zu beginnen.` })
	},
	{
		test: (e) => e === "mission.rights_decided" || e === "mission.rights_revoked",
		say: (e) => ({ was: `Die Vollmachten für den Auftrag wurden neu festgelegt, ${fr(e.tools) || "keine"} stehen offen.` })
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
		say: (e) => ({ was: `Der Fortschritt des Auftrags in der Etappe ${_r(e.stage)} wurde festgehalten.` })
	},
	{
		test: (e) => e === "progression.level_up",
		say: (e) => ({
			was: `${G(e.role)} ist auf Stufe ${Math.trunc(Number(e.level) || 1)} gestiegen.`,
			warum: "Die Rolle hat genug Erfahrung für den nächsten Grad gesammelt."
		})
	},
	{
		test: (e) => e === "skill.activated",
		say: (e) => ({ was: `${G(e.role)} setzt die Fähigkeit ${dr(e.skillName, 40) || "aus dem eigenen Vorrat"} ein.` })
	},
	{
		test: (e) => e === "skill.outjob.done",
		say: (e) => ({ was: `${G(e.role)} hat die Fähigkeit ${dr(e.skillName, 40) || "aus der Arbeit"} fertig geschmiedet.` })
	},
	{
		test: (e) => e.startsWith("skill.outjob."),
		say: (e) => ({ was: `${G(e.role)} schmiedet aus der Arbeit eine neue Fähigkeit.` })
	},
	{
		test: (e) => e === "skill.fused",
		say: (e) => ({ was: `${G(e.role)} hat ${fr(e.fusedNames)} Fähigkeiten zu ${dr(e.name || e.skillName, 40) || "einer neuen"} verschmolzen.` })
	},
	{
		test: (e) => e === "skill.sync_error",
		say: () => ({ was: "Eine Fähigkeit konnte nicht festgehalten werden; der Lauf blieb davon unberührt." })
	},
	{
		test: (e) => e === "skill.prefs",
		say: (e) => ({ was: `${G(e.role)} hat festgelegt, wie eigene Fähigkeiten entstehen.` })
	},
	{
		test: (e) => e === "guild.select" || e === "guild.identity",
		say: (e) => ({ was: `${G(e.role)} wurde für diesen Auftrag aus der Gilde gewählt.` })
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
			was: `${G(e.role || e.name)} hat den eigenen Stand in der Gilde nachgezogen.`,
			warum: Cr(e.status) ? `Die Rolle meldet sich als ${Cr(e.status)}.` : ""
		})
	},
	{
		test: (e) => e === "agent.spawn",
		say: (e) => ({ was: `${G(e.role)} ist neu in der Gilde und einsatzbereit.` })
	},
	{
		test: (e) => e === "agent.retired",
		say: (e) => ({ was: `${G(e.role)} ist aus dem Dienst geschieden.` })
	},
	{
		test: (e) => e === "role.added",
		say: (e) => ({ was: `Die Rolle ${G(e.role || e.name)} ist neu in der Fabrik.` })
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
		say: (e) => ({ was: `Der Leitstand ist wach und hält ${fr(e.activity)} Meldungen im Blick.` })
	},
	{
		test: (e) => e === "manager.wait" || e === "manager.wait_timeout",
		say: (e, t) => ({
			was: `${G(e.role)} wartet auf die Antwort einer anderen Rolle.`,
			warum: t === "manager.wait_timeout" ? "Die Wartezeit ist überschritten, der Leitstand greift ein." : ""
		})
	},
	{
		test: (e) => e === "manager.wake" || e === "manager.activity_wake",
		say: (e) => ({ was: `${G(e.role)} wurde geweckt, weil ${wr(e)}.` })
	},
	{
		test: (e) => e === "manager.wake_deferred" || e === "manager.activity_pending",
		say: (e) => ({ was: `Eine Meldung für ${G(e.role)} bleibt liegen, bis die Rolle wieder frei ist.` })
	},
	{
		test: (e) => e.startsWith("manager."),
		say: (e) => ({ was: `Der Leitstand hat den Ablauf von ${G(e.role)} nachgezogen.` })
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
		say: (e) => ({ was: e.jobs === void 0 ? "Die Fabrik ist gestartet und nimmt Arbeit an." : `Die Fabrik hat ${fr(e.jobs)} offene Arbeiten nach dem Neustart übernommen.` })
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
		say: (e) => ({ was: `Die Fabrik hat ${pr(e.done, "Meldung", "Meldungen")} zugestellt und ${fr(e.ignored)} übersprungen, weil sie schon erledigt waren.` })
	},
	{
		test: (e) => e.startsWith("event."),
		say: () => ({ was: "Eine Meldung konnte nicht zugestellt werden; die Fabrik versucht es erneut." })
	},
	{
		test: (e) => e === "capabilities.sync" || e === "capabilities.refresh",
		say: (e) => ({
			was: "Die Fabrik hat die Liste der Modelle und ihrer Fähigkeiten abgeglichen.",
			warum: fr(e.rows || e.updated) ? `${mr(e.rows || e.updated, "Eintrag", "Einträge")} ${hr(e.rows || e.updated)} jetzt bekannt.` : ""
		})
	},
	{
		test: (e) => e.startsWith("capabilities."),
		say: () => ({ was: "Der Abgleich der Modelle ist gescheitert; die Fabrik arbeitet mit dem letzten Stand." })
	},
	{
		test: (e) => e === "user.message",
		say: (e) => ({ was: `Du hast ${G(e.role)} eine Nachricht geschickt.` })
	},
	{
		test: (e) => e === "input.classified",
		say: (e) => ({ was: `Eine Nachricht an ${G(e.role)} ist eingeordnet und liegt bereit.` })
	},
	{
		test: (e) => e === "input.unclassified",
		say: (e) => ({ was: `Eine Nachricht an ${G(e.role)} ließ sich nicht einordnen und liegt als Hinweis bereit.` })
	},
	{
		test: (e) => e === "input.impact",
		say: (e) => ({ was: `Die Änderung am Auftrag betrifft ${fr(e.affected)} laufende Arbeiten.` })
	},
	{
		test: (e) => e.startsWith("intake."),
		say: () => ({ was: "Eine Anfrage ist angenommen und einer Spur zugeordnet." })
	},
	{
		test: (e) => e === "context.overflow",
		say: (e) => ({
			was: `${G(e.role)} konnte den Auftrag nicht vollständig aufnehmen, weil er zu groß war.`,
			dann: "Teile den Auftrag kleiner, dann passt er wieder."
		})
	},
	{
		test: (e) => e === "context.recovery" || e === "context.prompt",
		say: (e) => ({ was: `${G(e.role)} hat den Inhalt gekürzt, damit der Auftrag in den verfügbaren Platz passt.` })
	},
	{
		test: (e) => e === "compression.applied",
		say: (e) => ({ was: `Die Fabrik hat ${fr(e.savedBytes)} Zeichen gespart, damit der Auftrag in den Platz passt.` })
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
		say: (e) => ({ was: `${G(e.role)} hat ${fr(e.notes)} Notizen für den weiteren Verlauf im Blick.` })
	},
	{
		test: (e) => e.startsWith("session."),
		say: () => ({ was: "Eine Notiz konnte nicht festgehalten werden; sie fehlt im Bericht." })
	},
	{
		test: (e) => e === "swarm.plan",
		say: (e) => ({ was: `Ein Schwarm aus ${pr(e.jobs, "Rolle", "Rollen")} wurde für den Auftrag geplant.` })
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
		say: (e) => ({ was: `${G(e.reviewerRole || e.role)} hat ${pr(e.findings, "Befund", "Befunde")} gegen die Arbeit gelegt.` })
	},
	{
		test: (e) => e === "relation.turn",
		say: (e) => ({ was: `${G(e.role)} hat die nächste Runde der Gegenprüfung begonnen.` })
	},
	{
		test: (e) => e === "relation.error",
		say: () => ({ was: "Die Gegenprüfung konnte nicht fortgesetzt werden; der Befund bleibt offen." })
	},
	{
		test: (e) => e === "queue.whitelist_blocked",
		say: (e) => ({ was: `${G(e.role)} durfte nicht starten, weil die Rolle nicht freigegeben ist.` })
	},
	{
		test: (e) => e === "queue.blocked_unsafe",
		say: (e) => ({ was: `${G(e.role)} wurde nicht gestartet, weil der Auftrag unsicher ist und keinen Schreibzugriff bekommt.` })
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
		say: (e) => ({ was: `${G(e.role)} hat den Auftrag samt Folgearbeiten abgebrochen.` })
	},
	{
		test: (e) => e === "repair.approval_pending",
		say: (e) => ({
			was: `Eine Reparatur für ${G(e.role)} wartet auf deine Freigabe.`,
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
		say: (e) => ({ was: `Eine Reparatur für ${G(e.role)} wurde eingereiht.` })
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
		test: (e) => e === "forum.post_error",
		say: () => ({ was: "Eine Chronik-Meldung konnte nicht geschrieben werden; der Vorgang selbst lief weiter." })
	},
	{
		test: (e) => e.startsWith("config."),
		say: () => ({ was: "Die Einstellungen der Fabrik wurden geändert und gelten ab sofort." })
	},
	{
		test: (e) => e === "stage.timing",
		say: (e) => gr[String(e.stage || "")] ? { was: `${G(e.role)} hat den Abschnitt „${_r(e.stage)}“ beendet.` } : { was: `${G(e.role)} hat einen Arbeitsschritt beendet.` }
	},
	{
		test: (e) => e === "orchestrator.adjust",
		say: () => ({ was: "Die Fabrik hat die Einteilung angepasst, damit der Auftrag weiterläuft." })
	},
	{
		test: (e) => e.endsWith(".persistent"),
		say: (e, t) => ({ was: `${G(e.role || t.split(".")[0].replace(/_/g, "-"))} ist als fester Platz besetzt.` })
	},
	{
		test: (e) => e === "legacy.team" || e === "gitqa.team",
		say: (e) => ({ was: `Das feste Team ist mit ${pr(e.agents, "Rolle", "Rollen")} besetzt.` })
	},
	{
		test: (e) => e === "legacy.job",
		say: (e) => ({ was: `${G(e.role)} hat einen Auftrag aus dem alten Stand übernommen.` })
	},
	{
		test: (e) => e === "contract.resolve_error",
		say: (e) => ({
			was: `${G(e.role)} hat ein Ergebnis abgegeben, das sich nicht prüfen ließ.`,
			dann: "Lass die Rolle das Ergebnis erneut abgeben."
		})
	}
], Er = "Ein Vorgang ohne Beschreibung ist eingetroffen; die Aufzeichnung nennt weder Auslöser noch Folge.";
function Dr(e = {}) {
	let t = e.payload && typeof e.payload == "object" ? e.payload : e, n = String(e.type || ""), r = Tr.find((e) => e.test(n)), i = r && r.say(t, n) || {}, a = ur(i.was);
	return a ? {
		was: a,
		warum: ur(i.warum),
		dann: ur(i.dann),
		gap: !1
	} : {
		was: Er,
		warum: "",
		dann: "",
		gap: !0
	};
}
function Or(e = {}) {
	let t = Dr(e);
	return [
		t.was,
		t.warum,
		t.dann
	].filter(Boolean).join(" ");
}
var kr = Object.freeze([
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
]), Ar = (e) => {
	let t = Math.trunc(Number(e) || 0);
	return t >= 0 && t < kr.length ? kr[t] : String(t);
}, jr = [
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
function Mr(e) {
	let t = ur(e).replace(/„[^“]*“/g, " ");
	return t ? jr.some((e) => e.test(t)) : !1;
}
function Nr(e) {
	let t = ur(e), n = [], r = t.match(/(\d+)\s*(?:Teamaufträge|Teamauftraege|Teilaufträge|Aufträge|Auftraege|Pakete|Arbeitspakete|Schritte|Jobs)/i);
	/zerleg|teilt|atomiz|split/i.test(t) ? n.push(r ? `den Plan in ${Ar(r[1])} kleine Pakete geteilt` : "den Plan auf dem Tisch ausgebreitet und geteilt") : r && n.push(`die Arbeit in ${Ar(r[1])} kleine Pakete geteilt`), /fehlt|ENOENT|nicht gefunden|missing|existiert nicht|no such/i.test(t) && n.push("ein Blatt liegt noch nicht auf dem Tisch");
	let i = t.match(/(\d+)\s*\/\s*(\d+)/);
	if (i && Number(i[2]) > 0) {
		let e = Number(i[1]) / Number(i[2]);
		n.push(e >= .6 ? "die meisten Schritte kennen ihren Platz" : "einige Schritte suchen noch ihren Platz");
	} else /offen|open/i.test(t) && n.push("ein paar offene Punkte warten noch am Tisch");
	return n;
}
var Pr = (e) => e.join(", ");
function Fr(e, t = "") {
	let n = ur(e);
	if (!n) return ur(t);
	if (!Mr(n)) return n;
	let r = Pr(Nr(n));
	if (!r) return ur(t);
	let i = r.charAt(0).toUpperCase() + r.slice(1);
	return /[.!?]$/.test(i) ? i : `${i}.`;
}
// factory/shared/domain.mjs
function Ir(e) {
	return e?.status || e?.state || "queued";
}
function Lr(e) {
	let t = String(e || "");
	return t.startsWith("tool.") ? "tool" : t.startsWith("routing.") ? "routing" : t.startsWith("board.") ? "board" : t.startsWith("orchestrator.") ? "adjust" : t.startsWith("skill.") ? "skill" : t.startsWith("progression.") ? "progression" : t.startsWith("job.") || t.startsWith("llm.") ? "job" : "system";
}
function Rr(e) {
	return Ir(e);
}
function zr(e) {
	let t = String(e ?? ""), n = 0x811c9dc5;
	for (let e = 0; e < t.length; e += 1) n ^= t.charCodeAt(e), n = Math.imul(n, 16777619);
	return n >>> 0;
}
function Br(e, t) {
	return !Array.isArray(e) || e.length === 0 ? "" : e[zr(t) % e.length];
}
var Vr = Object.freeze({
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
function Hr(e) {
	let t = String(e || "").toLowerCase();
	return Vr[t] || {
		title: t || "Gefährte",
		toolNoun: "Werkbank",
		roomVerb: "bearbeitet"
	};
}
function Ur({ activeJob: e = null, latestEvent: t = null, recentCompleted: n = null, actorName: r = "", phaseLabel: i = "", taskShort: a = "", nowMs: o = 0 } = {}) {
	let s = Math.floor((o || 0) / 45e3);
	if (e) {
		let t = e.role || "", n = Hr(t), o = r || t, s = Fr(a || e.state, ""), c = i || Br([
			"Im Takt",
			"Am Werk",
			"Wacht"
		], `${e.id}|tag`);
		return {
			tagText: c,
			summary: Br([
				s ? `${o} ${n.roomVerb}. ${s}` : `${o} ${n.roomVerb}.`,
				s ? `${o} am ${n.toolNoun}. ${s}` : `${o} am ${n.toolNoun}.`,
				s ? `${c}. ${o}. ${s}` : `${c}. ${o} ist am Werk.`
			], `${e.id}|${e.state}|${s}`)
		};
	}
	if (t) {
		let e = String(t.type || ""), n = Or(t).replace(/^[a-z0-9_-]+\s{2}/i, "").trim(), i = String(r || "").trim(), a = i && n.toLowerCase().startsWith(i.toLowerCase()), o = n ? i && !a && n.toLowerCase() !== i.toLowerCase() ? `${i}. ${n}` : n : `${i ? `${i}. ` : ""}Ein neuer Vorgang ist eingetroffen.`;
		return {
			tagText: e.startsWith("llm.") ? "Stimme" : e.startsWith("tool.") ? t.werkzeug || t.payload?.werkzeug || "Klinge" : e.startsWith("routing.") ? "Pfad" : e.startsWith("skill.") ? "Talent" : e.startsWith("progression.") ? "Erfahrung" : "Impuls",
			summary: o
		};
	}
	if (n) {
		let e = r || n.role || "Gilde", t = Fr(a, "");
		return {
			tagText: n.exit === 0 ? "Vollendet" : "Geprüft",
			summary: Br([t ? `${e} legte die Arbeit ab. ${t}` : `${e} legte die Arbeit ab.`, t ? `Zuletzt am Amboss. ${e}. ${t}` : `Zuletzt am Amboss. ${e} hat abgelegt.`], `${n.id}|done`)
		};
	}
	return {
		tagText: Br([
			"Wacht",
			"Ruht",
			"Bereit"
		], `idle-tag|${s}`),
		summary: Br([
			"Die Gilde ist bereit. Wache am Feuer.",
			"Die Werkbänke sind geordnet. Sie warten auf den nächsten Funken.",
			"Ruhige Halle. Die Schmiede hält den Takt bereit.",
			"Alle Plätze sind aufmerksam. Bereit für neue Aufträge."
		], `idle-sum|${s}`)
	};
}
// factory/web/VirtualList.jsx
var Wr = typeof window < "u" ? _.useLayoutEffect : _.useEffect, Gr = 10;
function Kr({ items: e = [], itemHeight: t = 44, threshold: n = 40, overscan: r = 4, id: i, className: a = "", ariaLive: o, role: s, empty: c = null, header: l = null, renderItem: u, getKey: d, preserveScrollOnPrepend: f = !1, resetKey: p = "", scrollToTopSeq: m = 0, onScrollLockChange: h, onPrependedWhileLocked: g }) {
	let v = (0, _.useRef)(null), y = (0, _.useRef)(0), b = (0, _.useRef)(!1), x = (0, _.useRef)(null), S = (0, _.useRef)(p), C = (0, _.useRef)(m), [w, T] = (0, _.useState)(0), [E, D] = (0, _.useState)(320), O = (e, t) => d ? d(e, t) : e?.id ?? t;
	(0, _.useEffect)(() => {
		let e = v.current;
		if (!e) return;
		let t = () => {
			let t = Number(e.clientHeight || 0);
			t > 0 && D(t);
		};
		if (t(), typeof ResizeObserver == "function") {
			let n = new ResizeObserver(t);
			return n.observe(e), () => n.disconnect();
		}
	}, []), Wr(() => {
		let n = v.current;
		if (!n) return;
		if (S.current !== p || C.current !== m) {
			S.current = p, C.current = m, n.scrollTop = 0, y.current = 0, T(0), b.current && (b.current = !1, h?.(!1)), x.current = e.length ? O(e[0], 0) : null;
			return;
		}
		let r = e.length ? O(e[0], 0) : null;
		if (f && b.current && x.current !== null && r !== null && r !== x.current) {
			let r = e.findIndex((e, t) => O(e, t) === x.current);
			if (r > 0) {
				let e = r * t, i = (y.current || n.scrollTop || 0) + e;
				n.scrollTop = i, y.current = i, T(i), g?.(r);
			}
		}
		x.current = r;
	}, [
		e,
		t,
		f,
		p,
		m
	]);
	let k = Ze({
		itemCount: e.length,
		itemHeight: t,
		scrollTop: w,
		viewportHeight: E,
		overscan: r,
		threshold: n
	}), A = e.slice(k.startIndex, k.endIndex);
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		ref: v,
		id: i,
		className: a,
		"aria-live": o,
		role: s,
		"data-virtualized": k.virtualized ? "1" : "0",
		"data-total-items": e.length,
		onScroll: (t) => {
			let r = t.currentTarget.scrollTop || 0;
			if (y.current = r, (e.length > n || w !== 0) && T(r), f) {
				let e = r > Gr;
				e !== b.current && (b.current = e, h?.(e));
			}
		},
		children: [l, e.length === 0 ? c : /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
			k.topPx > 0 ? /* @__PURE__ */ (0, U.jsx)("div", {
				className: "virt-spacer",
				style: { height: `${k.topPx}px` },
				"aria-hidden": "true"
			}) : null,
			A.map((e, t) => {
				let n = k.startIndex + t, r = d ? d(e, n) : n;
				return /* @__PURE__ */ (0, U.jsx)(_.Fragment, { children: u(e, n) }, r);
			}),
			k.bottomPx > 0 ? /* @__PURE__ */ (0, U.jsx)("div", {
				className: "virt-spacer",
				style: { height: `${k.bottomPx}px` },
				"aria-hidden": "true"
			}) : null
		] })]
	});
}
// factory/web/SessionsPanel.jsx
function qr({ store: e }) {
	let { sessions: t, jobs: n, selectedSessionId: r } = H(e, e.selectors.sessions), [i, a] = (0, _.useState)(""), o = t.filter((e) => e.state === "active").length, s = t.filter((e) => e.state !== "active").length, c = (e) => n.filter((t) => t.sessionId === e).slice(0, 4);
	return /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "panel chats",
		id: "p-chats",
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "phead",
				children: [/* @__PURE__ */ (0, U.jsx)("h2", { children: "Kapitel" }), /* @__PURE__ */ (0, U.jsxs)("span", {
					className: "hint",
					id: "chat-count",
					children: [
						t.length,
						" · ",
						o,
						" aktiv · ",
						s,
						" Archiv"
					]
				})]
			}),
			/* @__PURE__ */ (0, U.jsx)(Kr, {
				id: "chats",
				className: "chatlist",
				items: t,
				itemHeight: 84,
				threshold: 35,
				getKey: (e) => e.id,
				empty: /* @__PURE__ */ (0, U.jsx)("div", {
					className: "chat-empty",
					children: "Noch kein Kapitel. Unten eins anlegen oder einfach einen Auftrag senden — das Kapitel entsteht automatisch."
				}),
				renderItem: (t) => {
					let n = c(t.id), i = Math.max(0, Number(t.jobs || 0) - n.length);
					return /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "chat" + (t.id === r ? " on" : ""),
						"data-session": t.id,
						role: "button",
						tabIndex: 0,
						onClick: () => e.selectSession(t.id),
						onKeyDown: (n) => {
							(n.key === "Enter" || n.key === " ") && (n.preventDefault(), e.selectSession(t.id));
						},
						children: [
							/* @__PURE__ */ (0, U.jsxs)("div", {
								className: "chat-top",
								children: [/* @__PURE__ */ (0, U.jsx)("span", {
									className: "chat-name",
									children: t.name
								}), /* @__PURE__ */ (0, U.jsx)("span", {
									className: "chat-meta",
									children: t.state === "active" ? "aktiv" : Be(t, { compact: !0 })
								})]
							}),
							/* @__PURE__ */ (0, U.jsxs)("div", {
								className: "chat-meta",
								children: [
									t.project || "ohne Projekt",
									" · ",
									Number(t.jobs || 0),
									" Turns · ",
									Re(t.updatedAt)
								]
							}),
							n.length ? /* @__PURE__ */ (0, U.jsx)("div", {
								className: "chat-turns",
								children: n.map((t) => /* @__PURE__ */ (0, U.jsxs)("div", {
									className: "chat-turn",
									"data-turn": t.id,
									role: "button",
									tabIndex: 0,
									onClick: (n) => {
										n.stopPropagation(), e.openJobDossier(t.id).catch((t) => e.showToast("Akte nicht lesbar: " + t.message));
									},
									onKeyDown: (n) => {
										(n.key === "Enter" || n.key === " ") && (n.preventDefault(), n.stopPropagation(), e.openJobDossier(t.id).catch((t) => e.showToast("Akte nicht lesbar: " + t.message)));
									},
									children: [
										/* @__PURE__ */ (0, U.jsx)("span", {
											className: "role",
											children: t.role
										}),
										/* @__PURE__ */ (0, U.jsx)("span", {
											className: "task",
											children: String(t.task || "").replace(/\s+/g, " ").slice(0, 64) || "—"
										}),
										/* @__PURE__ */ (0, U.jsxs)("span", {
											className: "state",
											children: [Rr(t), t.exit === null || t.exit === void 0 ? "" : ` ${t.exit}`]
										})
									]
								}, t.id))
							}) : null,
							i > 0 ? /* @__PURE__ */ (0, U.jsxs)("div", {
								className: "chat-meta",
								children: [
									"+",
									i,
									" ältere Turns"
								]
							}) : null
						]
					});
				}
			}),
			/* @__PURE__ */ (0, U.jsxs)("form", {
				className: "chatnew",
				id: "chat-new",
				onSubmit: async (t) => {
					t.preventDefault();
					let n = i.trim();
					if (!n) document.getElementById("chat-name")?.focus();
					else try {
						await e.createSession({ name: n }), a("");
					} catch (t) {
						e.showToast("Fehler: " + t.message);
					}
				},
				children: [/* @__PURE__ */ (0, U.jsx)("input", {
					id: "chat-name",
					placeholder: "neues Kapitel — Name",
					maxLength: 80,
					autoComplete: "off",
					required: !0,
					value: i,
					onChange: (e) => a(e.target.value)
				}), /* @__PURE__ */ (0, U.jsx)("button", {
					className: "primary",
					type: "submit",
					children: "anlegen"
				})]
			})
		]
	});
}
// factory/web/MissionPanel.jsx
var Jr = [
	"queued",
	"running",
	"waiting"
], Yr = /* @__PURE__ */ new Set([
	"complete",
	"blocked",
	"failed",
	"invalid_contract",
	"running",
	"waiting"
]), Xr = {
	queued: "eingereiht",
	running: "läuft",
	waiting: "wartet",
	complete: "fertig",
	blocked: "blockiert",
	failed: "gescheitert",
	invalid_contract: "Regel verletzt",
	pending: "steht aus",
	complete_with_errors: "fertig mit Fehlern"
}, Zr = (e) => Xr[String(e || "")] || "steht aus";
function Qr(e) {
	let t = Number(e);
	if (!Number.isFinite(t) || t <= 0) return "—";
	if (t < 1e3) return t + " ms";
	let n = Math.round(t / 1e3);
	if (n < 60) return n + " s";
	let r = Math.floor(n / 60);
	return r < 60 ? r + " m " + n % 60 + " s" : Math.floor(r / 60) + " h " + r % 60 + " m";
}
function $r(e, t = 420) {
	let n = String(e || "").replace(/\s+/g, " ").trim();
	return n.length > t ? n.slice(0, t - 1) + "…" : n;
}
function ei(e, t) {
	let n = (e) => e && Jr.includes(e.state), r = e?.stages?.[Math.max(0, Number(e.stageIndex) || 0)], i = r?.jobId ? t.find((e) => e.id === r.jobId) : null;
	return n(i) ? i.id : t.find((t) => t.role === "orchestrator" && n(t) && (!e?.sessionId || t.sessionId === e.sessionId))?.id || "";
}
function ti({ store: e }) {
	let { missions: t, jobs: n, progression: r, booted: i } = H(e, e.selectors.mission), [a, o] = (0, _.useState)(""), s = t?.current || null, c = s ? ei(s, n) : "", l = s?.stages || [], u = l.length, d = Math.min(Math.max(0, Number(s?.stageIndex) || 0), Math.max(0, u - 1)), f = (s?.reports || []).slice(-10).reverse(), p = String(s?.goal || "").replace(/\s+/g, " ").trim(), m = s ? s.scope ? `${s.scope} — ${p}` : p : "", h = s ? j({
		state: s.state,
		index: d,
		total: u,
		replanPending: s.replanPending,
		revision: s.revision
	}) : "";
	return /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "panel mission",
		id: "p-mission",
		"data-job": c,
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "phead",
				children: [/* @__PURE__ */ (0, U.jsx)("h2", { children: "Mission" }), /* @__PURE__ */ (0, U.jsx)("span", {
					className: "hint",
					id: "mission-meta",
					children: i ? s ? h : `${t?.running || 0} laufen · ${t?.blocked || 0} blockiert` : /* @__PURE__ */ (0, U.jsx)("span", {
						className: "skel is-wide",
						role: "status",
						"aria-label": "Mission wird geladen"
					})
				})]
			}),
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "mission-body",
				children: [
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "mission-goal" + (s?.state === "blocked" ? " bad" : ""),
						id: "mission-goal",
						title: m.slice(0, 2e3),
						children: i ? s ? $r(m) : "Keine Mission. Ein Orchestrator-Auftrag startet eine." : /* @__PURE__ */ (0, U.jsx)("span", {
							className: "skel is-wide",
							role: "status",
							"aria-label": "Mission wird geladen"
						})
					}),
					s && l.length ? /* @__PURE__ */ (0, U.jsx)("div", {
						className: "mission-track",
						"aria-label": "Stufenfortschritt",
						children: l.map((e, t) => {
							let n = String(e.state || "pending"), r = Yr.has(n) ? n : n === "complete_with_errors" ? "failed" : "pending";
							return /* @__PURE__ */ (0, U.jsx)("span", {
								className: `mission-step ${r}${t === d ? " current" : ""}`,
								title: `${e.stage || "Stufe " + (t + 1)}: ${Zr(n)}`
							}, (e.stage || "s") + "-" + t);
						})
					}) : null,
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "mission-grid",
						children: [/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "mission-col",
							children: [/* @__PURE__ */ (0, U.jsx)("div", {
								className: "label",
								children: "Stufen"
							}), /* @__PURE__ */ (0, U.jsxs)("div", {
								className: "mission-stages",
								id: "mission-stages",
								children: [i ? null : /* @__PURE__ */ (0, U.jsx)("div", {
									className: "mission-empty",
									children: /* @__PURE__ */ (0, U.jsx)("span", {
										className: "skel is-wide",
										role: "status",
										"aria-label": "Stufen werden geladen"
									})
								}), s ? l.length ? l.map((e, t) => {
									let i = String(e.state || "pending"), a = Yr.has(i) ? i : i === "complete_with_errors" ? "failed" : "", o = e.jobId ? n.find((t) => t.id === e.jobId) : null, c = Array.isArray(o?.activatedSkills) && o.activatedSkills.length ? o.activatedSkills : (r?.recentActivations || []).filter((t) => e.jobId && t.jobId === e.jobId), l = (r?.recentImpulses || []).find((t) => e.jobId && t.jobId === e.jobId || t.missionId && s.id && t.missionId === s.id && t.summary);
									return /* @__PURE__ */ (0, U.jsxs)(_.Fragment, { children: [
										/* @__PURE__ */ (0, U.jsxs)("div", {
											className: "mission-stage",
											children: [
												/* @__PURE__ */ (0, U.jsx)("span", {
													className: "name",
													children: e.stage || "—"
												}),
												/* @__PURE__ */ (0, U.jsx)("span", {
													className: "dur",
													children: Qr(e.durationMs)
												}),
												/* @__PURE__ */ (0, U.jsx)("span", {
													className: `badge ${a}`,
													children: Zr(i)
												})
											]
										}),
										e.error ? /* @__PURE__ */ (0, U.jsx)("div", {
											className: "mission-error",
											title: e.error,
											children: k(e.error).text
										}) : null,
										e.report ? (() => {
											let t = k(e.report);
											return /* @__PURE__ */ (0, U.jsxs)("div", {
												className: "mission-report",
												title: t.raw,
												children: [
													t.text,
													t.facts.length ? /* @__PURE__ */ (0, U.jsxs)("span", {
														className: "mission-facts",
														children: [" · ", t.facts.join(" · ")]
													}) : null,
													t.truncated ? /* @__PURE__ */ (0, U.jsx)("span", {
														className: "mission-more",
														children: " · mehr in den Details"
													}) : null
												]
											});
										})() : null,
										c.length ? /* @__PURE__ */ (0, U.jsxs)("div", {
											className: "orch-skill-activated",
											style: { "--fx-c1": c[0]?.animationSpec?.primaryColor || "#38bdf8" },
											children: ["⚡ Fähigkeit aktiviert: ", c.map((e) => `${e.skillName} (Lv.${e.level || 1})`).join(" · ")]
										}) : null,
										l?.summary ? /* @__PURE__ */ (0, U.jsxs)("div", {
											className: "mission-skill-note",
											children: ["✦ ", l.summary]
										}) : null
									] }, e.stage || t);
								}) : /* @__PURE__ */ (0, U.jsx)("div", {
									className: "mission-empty",
									children: "keine Stufen erfasst"
								}) : null]
							})]
						}), /* @__PURE__ */ (0, U.jsxs)("div", {
							className: "mission-col",
							children: [/* @__PURE__ */ (0, U.jsx)("div", {
								className: "label",
								children: "Zwischenberichte"
							}), /* @__PURE__ */ (0, U.jsx)("div", {
								className: "mission-reports",
								id: "mission-reports",
								children: s ? f.length ? f.map((e, t) => /* @__PURE__ */ (0, U.jsxs)("div", {
									className: "mission-report",
									children: [
										/* @__PURE__ */ (0, U.jsxs)("span", {
											className: "who",
											children: [
												String(e.createdAt || "").slice(11, 19),
												" · ",
												e.stage || "—"
											]
										}),
										" ",
										e.body || ""
									]
								}, e.id || t)) : /* @__PURE__ */ (0, U.jsx)("div", {
									className: "mission-empty",
									children: "noch kein Zwischenbericht"
								}) : null
							})]
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, U.jsxs)("form", {
				className: "mission-control",
				id: "mission-control",
				onSubmit: async (t) => {
					t.preventDefault();
					let n = a.trim();
					if (!c) e.showToast("Kein aktiver Orchestrator");
					else if (!n) document.getElementById("mission-message")?.focus();
					else try {
						await e.sendMissionMessage(c, n), o("");
					} catch (t) {
						e.showToast("Fehler: " + t.message);
					}
				},
				children: [
					/* @__PURE__ */ (0, U.jsx)("input", {
						id: "mission-message",
						placeholder: "Nachricht an den Orchestrator — Scope ändern, nachfragen",
						autoComplete: "off",
						maxLength: 4e3,
						disabled: !c,
						value: a,
						onChange: (e) => o(e.target.value)
					}),
					/* @__PURE__ */ (0, U.jsx)("button", {
						className: "primary",
						type: "submit",
						id: "mission-send",
						disabled: !c,
						children: "senden"
					}),
					s?.state === "blocked" ? /* @__PURE__ */ (0, U.jsx)("button", {
						className: "primary",
						type: "button",
						id: "mission-resume",
						onClick: async () => {
							if (s?.id) try {
								await e.resumeMission(s.id);
							} catch (t) {
								e.showToast("Fehler: " + t.message);
							}
						},
						children: "fortsetzen"
					}) : null,
					/* @__PURE__ */ (0, U.jsx)("button", {
						className: "ghost",
						type: "button",
						id: "mission-cancel",
						disabled: !c,
						onClick: async () => {
							if (!c) e.showToast("Kein aktiver Orchestrator");
							else if (globalThis.confirm?.("Laufenden Orchestrator abbrechen? Die Kind-Jobs bleiben sichtbar.")) try {
								await e.cancelMissionJob(c);
							} catch (t) {
								e.showToast("Fehler: " + t.message);
							}
						},
						children: "abbrechen"
					})
				]
			})
		]
	});
}
// factory/web/BoardPanel.jsx
function ni(e) {
	return e <= 1e3 ? 288 : 252;
}
function ri(e) {
	let t = String(e || "").trim();
	if (!t || t === "main") return "Leitstand";
	let n = V(t);
	return n && n !== t ? `${n} (${t})` : t;
}
function ii({ store: e }) {
	let { threads: t, statuses: n } = H(e, e.selectors.board), [r, i] = (0, _.useState)("all"), [a, o] = (0, _.useState)(""), [s, c] = (0, _.useState)(!1), l = H(e, (e) => e.selectedSessionId || "");
	(0, _.useEffect)(() => {
		i("all"), o(""), c(!1);
	}, [l]);
	let [u, d] = (0, _.useState)(() => ni(typeof window > "u" ? 1440 : window.innerWidth));
	(0, _.useEffect)(() => {
		if (typeof window > "u") return;
		let e = () => d(ni(window.innerWidth));
		return window.addEventListener("resize", e), () => window.removeEventListener("resize", e);
	}, []);
	let f = (0, _.useMemo)(() => t.slice().reverse(), [t]), p = (0, _.useMemo)(() => {
		let e = 0, t = 0, n = 0;
		for (let r of f) r.status === "closed" ? n += 1 : e += 1, r.pings?.length && (t += 1);
		return {
			all: f.length,
			open: e,
			pings: t,
			closed: n
		};
	}, [f]), m = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Map();
		for (let t of f) {
			let n = [
				t.title,
				t.author,
				V(t.author),
				...(t.pings || []).map((e) => e.role)
			];
			for (let e of t.comments || []) n.push(e.author, V(e.author), e.body);
			e.set(t.id, n.filter(Boolean).join(" ").toLowerCase());
		}
		return e;
	}, [f]), h = (0, _.useMemo)(() => ot(a), [a]), g = (0, _.useMemo)(() => f.filter((e) => r === "open" && e.status === "closed" || r === "closed" && e.status !== "closed" || r === "pings" && (!e.pings || !e.pings.length) ? !1 : st(m.get(e.id) || "", h)), [
		f,
		r,
		m,
		h
	]), v = /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "board-status-wrap",
		children: [/* @__PURE__ */ (0, U.jsxs)("button", {
			type: "button",
			className: `board-status-toggle ${s ? "is-open" : ""}`,
			onClick: () => c((e) => !e),
			"aria-expanded": s ? "true" : "false",
			children: [
				/* @__PURE__ */ (0, U.jsxs)("span", {
					className: "board-status-label",
					children: [/* @__PURE__ */ (0, U.jsx)("b", { children: "Team-Status" }), /* @__PURE__ */ (0, U.jsx)("span", { children: n.length ? `${n.length} ${n.length === 1 ? "Figur" : "Figuren"} im Dienst` : "noch kein Statusbericht" })]
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "board-status-dots",
					"aria-hidden": "true",
					children: n.slice(0, 6).map((e, t) => /* @__PURE__ */ (0, U.jsx)("span", {
						className: `board-role-pill state-${String(e.state || "idle").toLowerCase()}`,
						children: V(e.role) || e.role
					}, (e.id || e.role || "rolle") + "-" + t))
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "board-status-chevron",
					children: s ? "▲" : "▼"
				})
			]
		}), s ? /* @__PURE__ */ (0, U.jsx)("div", {
			className: "board-status-list",
			children: n.length ? n.slice(0, 8).map((e, t) => /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "statusline",
				children: [
					/* @__PURE__ */ (0, U.jsx)(hn, {
						role: e.role,
						size: 18
					}),
					/* @__PURE__ */ (0, U.jsx)("b", { children: ri(e.role) }),
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "status-state",
						children: e.state
					}),
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "status-summary",
						children: e.summary
					}),
					e.openTasks?.length ? /* @__PURE__ */ (0, U.jsxs)("span", {
						className: "status-open",
						children: ["offen: ", e.openTasks.join(" · ")]
					}) : null
				]
			}, (e.id || e.role || "rolle") + "-" + t)) : /* @__PURE__ */ (0, U.jsx)("div", {
				className: "statusline",
				children: "Board-Status leer. Beim nächsten Lauf schreibt der Agent ihn."
			})
		}) : null]
	});
	return /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "panel board",
		id: "p-board",
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "phead",
				children: [/* @__PURE__ */ (0, U.jsx)("h2", { children: "Forum" }), /* @__PURE__ */ (0, U.jsxs)("span", {
					className: "hint",
					id: "board-count",
					children: [
						f.length === 1 ? "1 Thread" : `${f.length} Threads`,
						" · ",
						p.open,
						" offen",
						h.length ? ` · ${g.length} Treffer` : ""
					]
				})]
			}),
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "board-toolbar",
				children: [/* @__PURE__ */ (0, U.jsx)("div", {
					className: "board-filters",
					role: "tablist",
					"aria-label": "Forum filtern",
					children: [
						{
							id: "all",
							label: "Alle",
							count: p.all
						},
						{
							id: "open",
							label: "Offen",
							count: p.open
						},
						{
							id: "pings",
							label: "Pings",
							count: p.pings
						},
						{
							id: "closed",
							label: "Ergebnis",
							count: p.closed
						}
					].map((e) => /* @__PURE__ */ (0, U.jsxs)("button", {
						type: "button",
						role: "tab",
						"aria-selected": r === e.id ? "true" : "false",
						className: `chip ${r === e.id ? "on" : ""}`,
						onClick: () => i(e.id),
						children: [
							e.label,
							" ",
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: "board-chip-n",
								children: e.count
							})
						]
					}, e.id))
				}), /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "board-search-wrap",
					children: [/* @__PURE__ */ (0, U.jsx)("input", {
						type: "search",
						className: "board-search",
						value: a,
						onChange: (e) => o(e.target.value),
						placeholder: "Titel, Rollen und alle Antworten durchsuchen…",
						title: "Durchsucht Titel, Autoren, Rollen und jeden Kommentar — nicht nur die letzten drei.",
						"aria-label": "Forum durchsuchen"
					}), a ? /* @__PURE__ */ (0, U.jsx)("button", {
						type: "button",
						className: "board-search-clear",
						onClick: () => o(""),
						"aria-label": "Filter leeren",
						children: "×"
					}) : null]
				})]
			}),
			/* @__PURE__ */ (0, U.jsx)(Kr, {
				id: "threads",
				items: g,
				itemHeight: u,
				threshold: 30,
				header: v,
				getKey: (e) => e.id,
				empty: /* @__PURE__ */ (0, U.jsx)("div", {
					className: "thread is-empty",
					children: /* @__PURE__ */ (0, U.jsx)("div", {
						className: "meta",
						children: f.length ? "Keine Threads passend zum aktuellen Filter." : "Forum leer. Offene Punkte und Rückfragen gehören hierher."
					})
				}),
				renderItem: (t) => {
					let n = t.status === "closed" ? "ergebnis" : t.comments?.length ? "antwort" : "frage", r = t.comments || [], i = r.length, a = i ? r[i - 1] : null, o = Math.max(0, i - 1);
					return /* @__PURE__ */ (0, U.jsxs)("div", {
						className: `thread is-${n}`,
						role: "button",
						tabIndex: 0,
						"data-thread": t.id,
						onClick: () => e.openThreadDossier(t.id).catch((t) => e.showToast("Thread nicht lesbar: " + t.message)),
						onKeyDown: (n) => {
							(n.key === "Enter" || n.key === " ") && (n.preventDefault(), e.openThreadDossier(t.id).catch((t) => e.showToast("Thread nicht lesbar: " + t.message)));
						},
						children: [
							/* @__PURE__ */ (0, U.jsxs)("div", {
								className: "who",
								children: [
									/* @__PURE__ */ (0, U.jsx)(hn, {
										role: t.author,
										size: 22
									}),
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: "thread-author",
										children: ri(t.author)
									}),
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: "meta",
										children: String(t.createdAt || "").slice(11, 16) || "—"
									}),
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: `thread-tag ${n}`,
										children: n
									})
								]
							}),
							/* @__PURE__ */ (0, U.jsx)("h3", { children: t.title }),
							a ? /* @__PURE__ */ (0, U.jsxs)("div", {
								className: "comment thread-latest-comment",
								children: [/* @__PURE__ */ (0, U.jsx)(hn, {
									role: a.author,
									size: 18
								}), /* @__PURE__ */ (0, U.jsxs)("div", {
									className: "txt",
									children: [
										/* @__PURE__ */ (0, U.jsx)("b", { children: ri(a.author) }),
										/* @__PURE__ */ (0, U.jsx)("span", { children: a.body }),
										o > 0 ? /* @__PURE__ */ (0, U.jsxs)("span", {
											className: "thread-more-replies",
											children: [
												"+",
												o,
												" ",
												o === 1 ? "frühere Antwort" : "frühere Antworten"
											]
										}) : null
									]
								})]
							}) : null,
							t.pings?.length ? /* @__PURE__ */ (0, U.jsx)("div", {
								className: "receipt-strip",
								"aria-label": "Zustellung",
								children: t.pings.map((e, n) => {
									let r = (t.receipts || {})[e.role] || {}, i = r.answeredAt ? "done" : r.seenAt ? "seen" : r.fetchedAt ? "fetched" : "open", a = {
										open: "zugestellt",
										fetched: "abgerufen",
										seen: "gelesen",
										done: "geantwortet"
									}[i];
									return /* @__PURE__ */ (0, U.jsxs)("span", {
										className: `ping ${i}`,
										children: [
											/* @__PURE__ */ (0, U.jsx)("i", { "aria-hidden": "true" }),
											/* @__PURE__ */ (0, U.jsx)("span", { children: e.role }),
											/* @__PURE__ */ (0, U.jsx)("span", {
												className: "ping-state",
												children: a
											})
										]
									}, (e.agentId || e.role || "ping") + "-" + n);
								})
							}) : null,
							/* @__PURE__ */ (0, U.jsxs)("div", {
								className: "thread-foot",
								children: [
									/* @__PURE__ */ (0, U.jsxs)("span", { children: [
										i,
										" ",
										i === 1 ? "Antwort" : "Antworten"
									] }),
									t.pings?.length ? /* @__PURE__ */ (0, U.jsxs)("span", { children: ["· ", t.pings.map((e) => "@" + e.role).join(" ")] }) : null,
									/* @__PURE__ */ (0, U.jsxs)("span", {
										className: "open" + (t.status === "closed" ? " closed" : ""),
										children: [t.status === "closed" ? "Ergebnis" : "Offen", " →"]
									})
								]
							})
						]
					});
				}
			})
		]
	});
}
// factory/web/LedgerPanel.jsx
function ai({ store: e }) {
	let { jobs: t, progression: n } = H(e, e.selectors.ledger), r = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Map();
		for (let t of n?.recentImpulses || []) t?.jobId && !e.has(t.jobId) && e.set(t.jobId, t);
		return e;
	}, [n]);
	return /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "panel ledger",
		id: "p-ledger",
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "phead",
				children: [
					/* @__PURE__ */ (0, U.jsx)("h2", { children: "Vorgänge" }),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "pact",
						children: /* @__PURE__ */ (0, U.jsx)("button", {
							className: "ghost",
							id: "jobtable-open",
							type: "button",
							onClick: () => e.openJobTableDossier("jobtable-open"),
							children: "tabelle"
						})
					}),
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "hint",
						children: "Klick öffnet die Akte"
					})
				]
			}),
			/* @__PURE__ */ (0, U.jsx)(Kr, {
				id: "jobs",
				className: "rows",
				items: t,
				itemHeight: 46,
				threshold: 40,
				getKey: (e) => e.id,
				empty: /* @__PURE__ */ (0, U.jsx)("div", {
					className: "row",
					children: /* @__PURE__ */ (0, U.jsx)("span", {
						className: "id",
						children: "noch keine Vorgänge"
					})
				}),
				renderItem: (t) => {
					let n = Ir(t), i = tn(t), a = r.get(t.id) || (t.sourceJobId ? r.get(t.sourceJobId) : null);
					return /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "row",
						role: "button",
						tabIndex: 0,
						"data-job": t.id,
						onClick: () => e.openJobDossier(t.id).catch((t) => e.showToast("Akte nicht lesbar: " + t.message)),
						onKeyDown: (n) => {
							(n.key === "Enter" || n.key === " ") && (n.preventDefault(), e.openJobDossier(t.id).catch((t) => e.showToast("Akte nicht lesbar: " + t.message)));
						},
						children: [
							/* @__PURE__ */ (0, U.jsxs)("span", {
								className: "who",
								children: [
									/* @__PURE__ */ (0, U.jsx)(hn, {
										role: t.role,
										size: 20
									}),
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: "role",
										children: t.role
									}),
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: "ledger-step-tag",
										title: `Arbeitsschritt: ${i.label}`,
										children: i.label
									}),
									String(t.jobKind || "work") === "skill_outjob" ? /* @__PURE__ */ (0, U.jsx)("span", {
										className: "ledger-outjob-tag",
										children: "⚒ Outjob"
									}) : null,
									Array.isArray(t.activatedSkills) && t.activatedSkills.length ? /* @__PURE__ */ (0, U.jsxs)("span", {
										className: "ledger-act-tag",
										children: [
											"⚡ ",
											t.activatedSkills.length,
											" Fähigkeit aktiviert"
										]
									}) : null
								]
							}),
							/* @__PURE__ */ (0, U.jsxs)("span", {
								className: "id",
								title: a?.summary || t.task || t.id,
								children: [String(t.task || "").replace(/\s+/g, " ").trim().slice(0, 84) || "ohne Auftrag", a?.summary ? /* @__PURE__ */ (0, U.jsxs)("span", {
									className: "ledger-learn-line",
									children: ["✦ ", a.summary]
								}) : null]
							}),
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: "time",
								children: qe(t)
							}),
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: `badge ${n}`,
								title: i.label,
								children: i.label
							})
						]
					});
				}
			}),
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "hints",
				children: [
					/* @__PURE__ */ (0, U.jsx)("b", { children: "1" }),
					" Gilde · ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: "2" }),
					" Vorgänge · ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: "3" }),
					" Forum · ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: "4" }),
					" Strom · ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: "5" }),
					" Routing · ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: "/" }),
					" Auftrag · ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: "c" }),
					" Büro · ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: "f" }),
					" Fokus · ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: "p" }),
					" Pause · ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: "r" }),
					" Neu"
				]
			})
		]
	});
}
// factory/web/TracePanel.jsx
var oi = [
	{
		id: "all",
		label: "alle"
	},
	{
		id: "job",
		label: "jobs"
	},
	{
		id: "mission",
		label: "mission"
	},
	{
		id: "skill",
		label: "skills"
	},
	{
		id: "tool",
		label: "tools"
	},
	{
		id: "routing",
		label: "routing"
	},
	{
		id: "board",
		label: "forum"
	}
];
function si(e) {
	return Or(e);
}
function ci(e) {
	let t = String(e?.type || "");
	if (!t.startsWith("routing.") && !t.startsWith("llm.")) return null;
	let n = e?.payload && typeof e.payload == "object" ? e.payload : e, r = n?.key || n?.keyId || e?.key;
	return r ? {
		key: String(r),
		model: String(n?.model || n?.modell || e?.model || ""),
		status: n?.status ?? null,
		at: e?.t || "",
		type: t
	} : null;
}
function li({ store: e, stageBridge: t }) {
	let { events: n, filter: r, paused: i, connection: a, lastEventId: o, traceError: s } = H(e, e.selectors.trace), [c, l] = (0, _.useState)(!1), [u, d] = (0, _.useState)(0), [f, p] = (0, _.useState)(0), m = (0, _.useMemo)(() => (n || []).map(ci).find(Boolean) || null, [n]), h = a?.state || "reconnecting", g = h !== "live", v = h === "offline" ? `Datenlücke: Verbindung getrennt (${a?.error || "Daemon nicht erreichbar"})` : h === "reconnecting" ? `Live-Strom wird verbunden — Replay läuft ab ID ${a?.lastEventId || o}` : `Datenstand veraltet — Fallback aktiv (${a?.error || "keine neuen Live-Ereignisse"})`, y = () => {
		let n = !i;
		e.setPaused(n), n ? t?.pauseScheduler?.() : t?.resumeScheduler?.();
	}, b = (0, _.useCallback)((e) => {
		l(e), e || d(0);
	}, []), x = (0, _.useCallback)((e) => {
		d((t) => t + e);
	}, []), S = () => {
		l(!1), d(0), p((e) => e + 1);
	}, C = (t) => {
		l(!1), d(0), p((e) => e + 1), e.loadTrace(t);
	};
	return /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "panel trace",
		id: "p-trace",
		"data-scroll-locked": c ? "1" : "0",
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "phead",
				children: [
					/* @__PURE__ */ (0, U.jsx)("h2", { children: "Strom" }),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "chips",
						id: "filters",
						children: oi.map((e) => /* @__PURE__ */ (0, U.jsx)("button", {
							className: "chip" + (r === e.id ? " on" : ""),
							"data-f": e.id,
							type: "button",
							onClick: () => C(e.id),
							children: e.label
						}, e.id))
					}),
					/* @__PURE__ */ (0, U.jsx)("button", {
						className: "ghost" + (i ? " on" : ""),
						id: "pause",
						type: "button",
						onClick: y,
						children: i ? "läuft weiter" : "pausieren"
					})
				]
			}),
			m ? /* @__PURE__ */ (0, U.jsxs)("button", {
				type: "button",
				className: "trace-key-float",
				title: `${m.key} · ${m.model || "Modell offen"} · ${m.type}`,
				onPointerEnter: () => e.setState({ focusKey: m.key }),
				onPointerLeave: () => e.setState({ focusKey: null }),
				onClick: () => {
					e.setStageView?.("router"), e.setState({ focusKey: m.key });
				},
				children: [
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "trace-key-kicker",
						children: "SCHLÜSSEL"
					}),
					/* @__PURE__ */ (0, U.jsx)("b", { children: m.key.length > 18 ? m.key.slice(0, 17) + "…" : m.key }),
					/* @__PURE__ */ (0, U.jsx)("small", { children: m.model ? m.model.split("/").pop().slice(0, 20) : "Routing" })
				]
			}) : null,
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "ev head",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "t",
						children: "Zeit"
					}),
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "type",
						children: "Typ"
					}),
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "msg",
						children: "Detail"
					})
				]
			}),
			/* @__PURE__ */ (0, U.jsx)("div", {
				className: "trace-gap" + (h === "offline" ? " bad" : ""),
				id: "trace-gap",
				hidden: !g,
				children: g ? v : ""
			}),
			c ? /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "trace-lock-bar",
				id: "trace-scroll-lock",
				role: "status",
				"aria-live": "polite",
				children: [/* @__PURE__ */ (0, U.jsxs)("span", {
					className: "trace-lock-label",
					children: [
						/* @__PURE__ */ (0, U.jsx)("i", {
							className: "trace-lock-dot",
							"aria-hidden": "true"
						}),
						"Scroll-Sperre aktiv",
						u > 0 ? ` · ${u} neu` : " · Leseposition fixiert"
					]
				}), /* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "ghost trace-lock-btn",
					id: "trace-jump-live",
					onClick: S,
					children: "Zum Neuesten ↑"
				})]
			}) : null,
			/* @__PURE__ */ (0, U.jsx)(Kr, {
				id: "events",
				className: "stream",
				ariaLive: "polite",
				items: n,
				itemHeight: 25,
				threshold: 40,
				preserveScrollOnPrepend: !0,
				resetKey: r,
				scrollToTopSeq: f,
				onScrollLockChange: b,
				onPrependedWhileLocked: x,
				getKey: (e, t) => e.id == null ? `ev-${e.t || ""}-${e.type || ""}-${t}` : `ev-${e.id}`,
				empty: s ? /* @__PURE__ */ (0, U.jsx)("div", {
					className: "row",
					children: /* @__PURE__ */ (0, U.jsx)("span", {
						className: "meta",
						children: s
					})
				}) : null,
				renderItem: (e) => /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "ev" + (e._fresh ? " fresh" : ""),
					"data-kind": Lr(e.type),
					"data-event-id": e.id == null ? void 0 : String(e.id),
					children: [
						/* @__PURE__ */ (0, U.jsx)("span", {
							className: "t",
							children: String(e.t || "").slice(11, 19)
						}),
						/* @__PURE__ */ (0, U.jsx)("span", {
							className: "type",
							children: e.type
						}),
						/* @__PURE__ */ (0, U.jsx)("span", {
							className: "msg",
							children: si(e)
						})
					]
				})
			})
		]
	});
}
var ui = {
	port: 7717,
	host: "127.0.0.1",
	entryMode: "orchestrator",
	workers: 3,
	workerRoles: [],
	maxSteps: 6,
	batch: {
		collectors: 4,
		thinkers: 1,
		editors: 2,
		reviewers: 3
	},
	heartbeatMs: 3e4,
	autonomy: 1,
	contractRetries: 2,
	maxDelegationRounds: 10,
	missionStageStallMs: 12e5,
	delegationWaitTimeoutMs: 0,
	boardAutoReply: !1,
	planFalsification: !0,
	requestTimeoutMs: 12e4,
	optimization: {
		activeProfile: "baseline",
		profiles: {
			baseline: {
				prompt: {
					budgetTokens: 0,
					tierShares: {
						P0: .35,
						P1: .35,
						P2: .3
					}
				},
				context: {
					maxBytes: 4e6,
					sessionBudgetBytes: 128e3,
					sessionBudgetMaxBytes: 512e3,
					sessionContextBytes: 32e3,
					sessionNoteMaxBytes: 1600,
					sessionSummaryMaxChars: 1800,
					sessionDigestMaxBytes: 64e3,
					archiveRetentionDays: 30
				},
				compression: {
					enabled: !0,
					maxDigestChars: 14e3,
					levels: {
						agent: {
							ratio: .82,
							keepRecent: 4,
							minBytes: 1200,
							method: "evidence-sieve",
							label: "Agent (mid-turn)"
						},
						turn: {
							ratio: .62,
							keepRecent: 6,
							minBytes: 800,
							method: "tail-window",
							label: "Turn (vor Runde)"
						},
						session: {
							ratio: .45,
							keepRecent: 3,
							minBytes: 512,
							method: "insight-report",
							label: "Session (nach Lauf)"
						}
					}
				},
				atomizer: {
					maxSteps: 12,
					minBudget: 600,
					maxGoalChars: 2e4
				},
				scoring: {
					noteWeights: {
						outcome: .75,
						recency: .15,
						evidence: .1
					},
					noteHalfLifeMs: 6048e5
				},
				measurement: {
					runs: 3,
					maxCalls: 20,
					timeoutMs: 15e4,
					maxTokens: 1400,
					provider: "nvidia",
					model: "nvidia/nemotron-3.5-lightning-30b-a3b",
					contextNotes: 28,
					noteBytes: 820,
					outputDir: "factory/data/benchmarks/runtime",
					maxProviderCalls: 8,
					minPromotionRuns: 3,
					trendEpsilon: .01,
					nextStepDownRatio: .05,
					rollbackStepUpRatio: .1,
					historyLimit: 50,
					requestTimeoutMs: 12e4,
					runtimeMaxOutputTokens: 8192
				}
			},
			candidate: {
				prompt: {
					budgetTokens: 0,
					tierShares: {
						P0: .35,
						P1: .35,
						P2: .3
					}
				},
				context: {
					maxBytes: 4e6,
					sessionBudgetBytes: 128e3,
					sessionBudgetMaxBytes: 512e3,
					sessionContextBytes: 8192,
					sessionNoteMaxBytes: 1600,
					sessionSummaryMaxChars: 1800,
					sessionDigestMaxBytes: 64e3,
					archiveRetentionDays: 30
				},
				compression: {
					enabled: !0,
					maxDigestChars: 14e3,
					levels: {
						agent: {
							ratio: .82,
							keepRecent: 4,
							minBytes: 1200,
							method: "evidence-sieve",
							label: "Agent (mid-turn)"
						},
						turn: {
							ratio: .62,
							keepRecent: 6,
							minBytes: 800,
							method: "tail-window",
							label: "Turn (vor Runde)"
						},
						session: {
							ratio: .45,
							keepRecent: 3,
							minBytes: 512,
							method: "insight-report",
							label: "Session (nach Lauf)"
						}
					}
				},
				atomizer: {
					maxSteps: 12,
					minBudget: 600,
					maxGoalChars: 2e4
				},
				scoring: {
					noteWeights: {
						outcome: .75,
						recency: .15,
						evidence: .1
					},
					noteHalfLifeMs: 6048e5
				},
				measurement: {
					runs: 3,
					maxCalls: 20,
					timeoutMs: 15e4,
					maxTokens: 1400,
					provider: "nvidia",
					model: "nvidia/nemotron-3.5-lightning-30b-a3b",
					contextNotes: 28,
					noteBytes: 820,
					outputDir: "factory/data/benchmarks/runtime",
					maxProviderCalls: 8,
					minPromotionRuns: 3,
					trendEpsilon: .01,
					nextStepDownRatio: .05,
					rollbackStepUpRatio: .1,
					historyLimit: 50,
					requestTimeoutMs: 12e4,
					runtimeMaxOutputTokens: 8192
				}
			}
		}
	}
}, di = String(typeof process < "u" && process.env && process.env.FACTORY_OPTIMIZATION_PROFILE || ui.optimization?.activeProfile || "baseline"), fi = ui.optimization?.profiles?.[di] || {}, pi = {
	...ui,
	optimization: fi
};
Object.freeze([
	{
		id: "vector",
		area: "routing",
		owner: "model_scores.vector",
		unit: "rating",
		min: 0,
		max: 1,
		neutral: .5,
		consumer: "vectorScore()",
		meaning: "Gelernter Qualitaetsvektor je Aufgabe, Provider und Modell; 0.5 ist Unwissen, nicht Mittelmaß."
	},
	{
		id: "pool",
		area: "routing",
		owner: "provider_models.weight",
		unit: "preference",
		min: 0,
		max: 10,
		neutral: 1,
		consumer: "preferenceBonus()",
		meaning: "Nutzer-Praeferenz. 0 pausiert, 1 ist neutral, 10 ist maximal +0.27 auf einen Score von 0..~1.3."
	},
	{
		id: "note",
		area: "context",
		owner: "session_notes.weight",
		unit: "trust",
		min: 0,
		max: 1,
		neutral: .5,
		consumer: "noteScore()",
		meaning: "Persistente Notiz. Der Digest rankt nach Gewicht, Rezenz und Evidenz statt nur nach Status."
	},
	{
		id: "promptTier",
		area: "prompt",
		owner: "promptPlan()",
		unit: "share",
		min: 0,
		max: 1,
		neutral: 0,
		consumer: "promptPlan()",
		meaning: "Budgetanteil je Systemprompt-Ebene: P0 Mission/Contract, P1 Rolle, P2 Skills. Board und Session-Kontext laufen nicht ueber promptPlan, sondern ueber sessionDigest-Bytes."
	},
	{
		id: "typography",
		area: "ui",
		owner: "theme.css",
		unit: "step",
		min: 400,
		max: 600,
		neutral: 400,
		consumer: "--fw-1..3",
		meaning: "Schriftschnitt-Stufe. 400 traegt Daten, 500 traegt Labels, 600 traegt Titel; keine Ad-hoc-Werte."
	}
]);
function mi(e, t, n, r = t) {
	let i = Number(e);
	return Number.isFinite(i) ? Math.max(t, Math.min(n, i)) : r;
}
function hi(e) {
	let t = mi(e, 0, 10, 1);
	return Number(((t - 1) * .03).toFixed(4));
}
function gi(e) {
	return String(Number.isInteger(e) ? e : Number(e.toFixed(2)));
}
function _i(e) {
	let t = mi(e, 0, 10, 1), n = hi(t);
	if (t <= 0) return {
		weight: t,
		bonus: n,
		label: "aus",
		neutral: !1,
		off: !0
	};
	let r = n > 0 ? `+${n.toFixed(2)}` : n < 0 ? `−${Math.abs(n).toFixed(2)}` : "neutral";
	return {
		weight: t,
		bonus: n,
		label: `${gi(t)} · ${r}`,
		neutral: n === 0,
		off: !1
	};
}
Object.freeze({ ...pi.optimization.scoring.noteWeights }), Number(pi.optimization.scoring.noteHalfLifeMs);
var vi = {
	P0: "Mission, Scope, Abnahme, Contract",
	P1: "Rollenauftrag",
	P2: "Skills"
};
Object.freeze([
	"P0",
	"P1",
	"P2"
].map((e) => Object.freeze({
	id: e,
	share: Number(pi.optimization.prompt.tierShares[e]),
	meaning: vi[e]
})));
var yi = Object.freeze({
	contractRejectRate: {
		warn: .05,
		escalate: .15,
		fail: .3,
		consumer: "report-weights + job-ledger (contractValidity)",
		meaning: "Anteil Versuche ohne gueltigen Contract (rejected / attempts)"
	},
	routeRegret: {
		warn: .05,
		escalate: .15,
		fail: .3,
		consumer: "report-weights",
		meaning: "1 - gewaehlter Score / bester Score"
	},
	contextLossRate: {
		warn: .2,
		escalate: .4,
		fail: .6,
		consumer: "report-weights (session.digest)",
		meaning: "Verworfene Notizen / alle Notizen im Digest"
	},
	noteDropHigh: {
		warn: 1,
		escalate: 3,
		fail: 10,
		consumer: "report-weights",
		meaning: "Verworfene Notizen mit Gewicht >= 0.8"
	},
	errorPressure: {
		warn: .35,
		escalate: .6,
		fail: .8,
		consumer: null,
		meaning: "Fehlversuche / Versuche eines Modells"
	},
	contractRetries: {
		warn: 1,
		escalate: 2,
		fail: 3,
		consumer: null,
		meaning: "Format-Korrekturversuche pro Job"
	},
	promptBudgetUse: {
		warn: .8,
		escalate: .95,
		fail: 1.01,
		consumer: "report-weights",
		meaning: "Benutzte Tokens / Budget"
	},
	qualityDrop: {
		warn: .5,
		escalate: .9,
		fail: 1.5,
		consumer: "analytics/cusum.mjs -> guild/ranking.mjs (qualityControl)",
		meaning: "CUSUM S/h nach Qualitaetsabfall"
	}
});
function bi(e, t) {
	let n = yi[e];
	if (!n) return "unknown";
	let r = Number(t);
	return Number.isFinite(r) ? r >= n.fail ? "fail" : r >= n.escalate ? "escalate" : r >= n.warn ? "warn" : "ok" : "unknown";
}
// factory/ui/github-common.js
function xi(e) {
	return "<span class=\"gh-kicker\">" + F(e) + "</span>";
}
function Si(e, t = "") {
	return "<span class=\"gh-pill" + (t ? " " + t : "") + "\">" + F(e) + "</span>";
}
function Ci(e) {
	let [t, ...n] = String(e || "").split("	");
	return t ? F(t) + (n.length ? " · " + F(n.join(" ")) : "") : "kein Commit gelesen";
}
function wi(e) {
	let t = e.primary ? "Haupt-Klon" : e.managed ? "verwaltet" : "extern";
	return "<div class=\"gh-wt-row\"><span class=\"gh-wt-branch\">" + F(e.branch || (e.detached ? "detached" : "?")) + "</span><span class=\"gh-wt-label\">" + F(t) + "</span><span class=\"gh-wt-path\" title=\"" + F(e.path) + "\">" + F(e.path) + "</span>" + (e.managed && !e.primary ? "<button class=\"ghost gh-remove\" data-path=\"" + F(e.path) + "\">entfernen</button>" : "") + "</div>";
}
function Ti(e, t) {
	e && (e.innerHTML = (t || []).map(wi).join("") || "<span class=\"gh-empty\">Keine Worktrees.</span>");
}
function Ei({ title: e = "Wirklich löschen?", text: t = "", checkboxLabel: n = "" } = {}) {
	return new Promise((r) => {
		let i = document.createElement("div");
		i.className = "dialog-backdrop", i.innerHTML = "<div class=\"dialog\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"gh-delete-title\"><h2 id=\"gh-delete-title\">" + F(e) + "</h2><p>" + F(t) + "</p>" + (n ? "<label class=\"dialog-check\"><input type=\"checkbox\" class=\"gh-delete-worktree\"><span>" + F(n) + "</span></label>" : "") + "<div class=\"dialog-actions\"><button type=\"button\" class=\"ghost gh-delete-cancel\">Abbrechen</button><button type=\"button\" class=\"primary is-danger gh-delete-ok\">Löschen</button></div></div>";
		let a = (e) => {
			i.remove(), document.removeEventListener("keydown", o), r(e);
		}, o = (e) => {
			e.key === "Escape" && a({
				ok: !1,
				removeWorktree: !1
			});
		};
		i.addEventListener("click", (e) => {
			e.target === i || e.target.closest(".gh-delete-cancel") ? a({
				ok: !1,
				removeWorktree: !1
			}) : e.target.closest(".gh-delete-ok") && a({
				ok: !0,
				removeWorktree: i.querySelector(".gh-delete-worktree")?.checked === !0
			});
		}), document.addEventListener("keydown", o), document.body.appendChild(i), i.querySelector(".gh-delete-ok")?.focus();
	});
}
async function Di({ id: e, label: t, api: n, refresh: r, toast: i }) {
	let a = await Ei({
		text: `Verbindung zu ${t || e} lösen? Die Registry-Zeile wird entfernt.`,
		checkboxLabel: "Arbeitsbaum mit entfernen"
	});
	return a.ok ? (await n("/api/github/repos/" + encodeURIComponent(e) + "?confirm=1" + (a.removeWorktree ? "&remove=1" : ""), { method: "DELETE" }), await r(), i(a.removeWorktree ? "Verbindung und Arbeitsbaum entfernt" : "Verbindung entfernt · Arbeitsbaum bleibt"), !0) : !1;
}
// factory/ui/github.js
var Oi = { "Content-Type": "application/json" }, ki = [
	"Basis",
	"Lesen",
	"Analyse",
	"Push + PR",
	"Manuell",
	"Blockiert"
], Ai = [
	"is-base",
	"is-muted",
	"is-muted",
	"is-ready",
	"is-warn",
	"is-danger"
];
function ji({ heading: e = !0 } = {}) {
	return (e ? "<h2>GitHub</h2>" : "") + "<div class=\"gh-console\" data-section=\"github\"><section class=\"gh-account\" aria-label=\"GitHub-Verbindung\"><span class=\"gh-account-mark\" aria-hidden=\"true\">GH</span><div class=\"gh-account-copy\">" + xi("Verbindung") + "<strong id=\"gh-status\">Status wird geladen …</strong><small id=\"gh-status-detail\">OAuth und lokale gh-Sitzung werden geprüft.</small></div><div class=\"gh-account-actions\"><button class=\"primary\" id=\"gh-connect\">GitHub verbinden</button><button class=\"ghost\" id=\"gh-import\">gh übernehmen</button><button class=\"ghost gh-icon\" id=\"gh-refresh\" title=\"Status und Branches neu laden\" aria-label=\"Aktualisieren\">↻</button><button class=\"ghost\" id=\"gh-logout\">trennen</button></div></section><p class=\"gh-hint\" id=\"gh-hint\">OAuth und lokale Sitzung werden getrennt geprüft. Tokens bleiben auf dem Server.</p><div id=\"gh-repos\" class=\"gh-repo-list\"></div><details class=\"gh-discover\" id=\"gh-discover\"><summary>" + xi("Weiteres Repository") + "<span>verbinden</span></summary><div id=\"gh-available\"></div></details></div>";
}
function Mi(e) {
	let t = e.factoryTrusted === !0;
	return "<article class=\"gh-repo\" data-id=\"" + F(e.id) + "\"><header class=\"gh-repo-head\"><div class=\"gh-repo-title\">" + xi("Repository") + "<h3 title=\"" + F(e.fullName) + "\">" + F(e.fullName) + "</h3></div>" + Si("verbunden", "is-live") + "</header><div class=\"gh-repo-meta\"><span>Basis <b>" + F(e.defaultBranch) + "</b></span><span class=\"gh-sep\" aria-hidden=\"true\">·</span><span>Git-QA bleibt bis zum Opt-in read-only</span></div><div class=\"gh-toolbar\"><button class=\"primary gh-overview-btn\">Branches &amp; PRs</button><button class=\"ghost gh-sync\">Sync</button><button class=\"ghost gh-list\">Worktrees</button><button class=\"ghost is-danger gh-delete-repo\">Verbindung löschen</button></div><div class=\"gh-overview\" aria-live=\"polite\"></div><details class=\"gh-details\"><summary>Worktrees, Vertrauen und Zugang</summary><div class=\"gh-worktree-form\"><input class=\"gh-branch\" placeholder=\"Branch für Worktree\" autocomplete=\"off\" aria-label=\"Branch für Worktree\"><button class=\"ghost gh-add\">Worktree anlegen</button></div><div class=\"gh-wt\"></div><label class=\"gh-switch\"><input type=\"checkbox\" class=\"gh-trust\"" + (t ? " checked" : "") + "><span class=\"gh-switch-copy\"><b>GitHub der Factory anvertrauen</b><small>Erlaubt Git-QA-Pushes nur auf <code>factory/integration/&lt;branch&gt;</code>. <code>main</code> bleibt gesperrt.</small></span><span class=\"gh-pill gh-trust-state\">" + (t ? "vertraut" : "read-only") + "</span></label></details><section class=\"gh-qa\" aria-label=\"Git-QA\"><div class=\"gh-section-head\"><div>" + xi("Git-QA") + "<strong>Optional. Standard ist read-only.</strong></div><span class=\"gh-pill\">max 3 Worker</span></div><div class=\"gh-qa-actions\"><button class=\"ghost gh-plan\">Plan erstellen</button><button class=\"primary gh-run\" disabled>Prüfen &amp; starten</button></div><div class=\"gh-plan-out\"><p class=\"gh-empty\">Noch kein Plan. „Plan erstellen“ liest nur.</p></div></section></article>";
}
function Ni(e) {
	let t = P("gh-status");
	if (!t) return;
	let n = e.connected === !0, r = e.gh?.available === !0, i = e.configured === !0, a = e.repos || [];
	t.textContent = n ? e.login : i ? "nicht verbunden" : r ? "lokale gh-Sitzung bereit" : "nicht verbunden";
	let o = P("gh-status-detail");
	if (o) {
		let t = a.length === 1 ? "1 Repository" : a.length + " Repositories";
		o.textContent = n ? "gh: " + (e.gh?.login || "bereit") + " · " + t + " verbunden" : i ? "OAuth ist eingerichtet; die Verbindung fehlt noch." : r ? "OAuth ist nicht konfiguriert. Die lokale gh-Sitzung ist der aktive Weg." : "OAuth fehlt und gh ist nicht angemeldet.";
	}
	let s = P("gh-hint");
	s && (s.textContent = n ? "Branches werden gegen die Basis gelesen. Sync ist der einzige Schreibzugriff auf das Remote." : r ? "gh ist lokal angemeldet. „gh übernehmen“ importiert die Sitzung serverseitig, ohne Token im Browser." : "OAuth oder gh nötig. Klone und Worktrees liegen unter dem Datenverzeichnis, nie im Projekt.");
	let c = P("gh-connect");
	c && (c.hidden = n, c.disabled = n || !i, c.title = i ? "OAuth-Fenster öffnen" : "OAuth-App fehlt: GITHUB_CLIENT_ID und GITHUB_CLIENT_SECRET setzen");
	let l = P("gh-import");
	l && (l.hidden = n, l.disabled = n || !r, l.title = r ? "Lokale gh-Anmeldung serverseitig übernehmen" : "gh ist nicht verfügbar oder nicht angemeldet"), document.querySelector(".gh-account-actions")?.classList.toggle("is-connected", n);
	let u = P("gh-logout");
	u && (u.disabled = !n);
	let d = P("gh-refresh");
	d && (d.disabled = !i && !n && !r);
	let f = P("gh-repos");
	if (f && (f.innerHTML = a.map(Mi).join("") || "<div class=\"gh-empty gh-empty-box\"><b>Kein Repository verbunden.</b><span>Öffne „Weiteres Repository“ und verbinde eines.</span></div>", !a.length)) {
		let e = P("gh-discover");
		e && (e.open = !0);
	}
}
function Pi(e) {
	return e.isBase ? {
		label: "Basis",
		state: "is-base",
		level: 0
	} : e.conflict ? {
		label: "Konflikt",
		state: "is-danger",
		level: 2
	} : Number(e.deletedFiles) > 0 ? {
		label: "Löschung",
		state: "is-warn",
		level: 4
	} : Number(e.ahead) > 0 ? {
		label: "bereit",
		state: "is-ready",
		level: 3
	} : {
		label: "leer",
		state: "is-muted",
		level: 1
	};
}
function Fi(e) {
	return e ? e.merged ? "<span class=\"gh-pill is-muted\">PR #" + F(e.number) + " merged</span>" : e.state === "open" ? "<a class=\"gh-pr-link\" href=\"" + F(e.htmlUrl) + "\" target=\"_blank\" rel=\"noopener\">PR #" + F(e.number) + " <span aria-hidden=\"true\">↗</span></a>" : "<span class=\"gh-pill is-muted\">PR #" + F(e.number) + " closed</span>" : "";
}
function Ii(e, t) {
	if (!e) return;
	if (!t || !Array.isArray(t.branches)) {
		e.innerHTML = "<p class=\"gh-empty\">Keine Branch-Daten.</p>";
		return;
	}
	let n = t.branches, r = (t.pulls || []).filter((e) => e.state === "open"), i = n.map((e) => {
		let n = Pi(e), r = e.pull ? Fi(e.pull) : e.isBase ? "<span class=\"gh-empty\">Baseline</span>" : Number(e.ahead) > 0 ? "<button class=\"ghost gh-pr\" data-branch=\"" + F(e.name) + "\" data-base=\"" + F(t.baseBranch) + "\">PR</button>" : "<span class=\"gh-empty\">kein PR</span>";
		return "<div class=\"gh-branch-row" + (e.isBase ? " is-base" : "") + "\"><div class=\"gh-branch-main\"><span class=\"gh-branch-mark\" aria-hidden=\"true\">" + (e.worktree ? "◉" : "⌁") + "</span><div><b title=\"" + F(e.name) + "\">" + F(e.name) + "</b><small title=\"" + F(e.lastCommit) + "\">" + Ci(e.lastCommit) + "</small></div></div><div class=\"gh-branch-delta\"><span class=\"is-ahead\">+" + F(e.ahead) + "</span><span class=\"is-behind\">−" + F(e.behind) + "</span><small>" + F(e.changedFiles) + " Datei(en)</small></div><div class=\"gh-risk-cell\"><span class=\"gh-pill " + n.state + "\">" + F(n.label) + "</span>" + (Number(e.deletedFiles) > 0 ? "<small>" + F(e.deletedFiles) + " gelöscht</small>" : "") + "</div><div class=\"gh-row-action\">" + r + "</div></div>";
	}).join(""), a = r.length ? "<div class=\"gh-pull-list\"><div class=\"gh-kicker\">Offene Pull Requests</div>" + r.map((e) => "<a class=\"gh-pull-row\" href=\"" + F(e.htmlUrl) + "\" target=\"_blank\" rel=\"noopener\"><span>#" + F(e.number) + "</span><b title=\"" + F(e.title) + "\">" + F(e.title || "ohne Titel") + "</b><small>" + F(e.head) + " → " + F(e.base) + "</small><span class=\"gh-pull-open\" aria-hidden=\"true\">↗</span></a>").join("") + "</div>" : "", o = n.length === 1 ? "Branch" : "Branches", s = r.length === 1 ? "offener PR" : "offene PRs";
	e.innerHTML = "<div class=\"gh-section-head\"><div>" + xi("Branches & Pull Requests") + "<strong>" + F(n.length) + " " + o + " · " + F(r.length) + " " + s + "</strong></div>" + Si("max " + F(t.maxParallel || 3) + " parallel") + "</div><div class=\"gh-branch-table\" role=\"table\" aria-label=\"Branches\"><div class=\"gh-table-head\" role=\"row\"><span>Branch</span><span>Stand</span><span>Risiko</span><span>PR</span></div>" + (i || "<p class=\"gh-empty\">Keine Branches.</p>") + "</div>" + a;
}
var Li = {
	planned: "Geplant",
	approved: "Freigegeben",
	needs_review: "Prüfung nötig",
	needs_approval: "Force-Freigabe nötig",
	blocked: "Blockiert",
	running: "Läuft",
	complete: "Fertig",
	partial: "Teilweise",
	skipped: "Übersprungen"
};
function Ri(e) {
	return Li[e] || "Unbekannt";
}
function zi(e) {
	return e === "approved" ? "is-ready" : e === "needs_review" || e === "planned" || e === "needs_approval" ? "is-warn" : e === "blocked" || e === "partial" ? "is-danger" : e === "complete" || e === "running" ? "is-live" : "is-muted";
}
function Bi(e, t) {
	if (!e) return;
	let n = e.closest(".gh-repo")?.querySelector(".gh-run");
	if (!t) {
		e.innerHTML = "<p class=\"gh-empty\">Noch kein Plan. „Plan erstellen“ liest nur.</p>", n && (n.disabled = !0, n.textContent = "Prüfen & starten");
		return;
	}
	let r = (t.branches || []).some((e) => Number(e.risk_level) >= 4);
	if (n) {
		let e = [
			"complete",
			"partial",
			"blocked",
			"running"
		].includes(t.state);
		n.disabled = e || r, n.textContent = r ? "Blockiert" : e ? "Lauf beendet" : t.state === "approved" ? "Starten" : "Prüfen & starten", n.title = r ? "Stufe 4/5 blockiert. Das Team entscheidet." : "";
	}
	let i = Number(t.review?.level) >= 4 ? "Teamentscheidung nötig" : t.review?.approved ? "Modellprüfung freigegeben" : "Modellprüfung nicht freigegeben", a = t.review && t.review.reason ? "<div class=\"gh-review " + (t.review.approved ? "is-ready" : "is-danger") + "\"><span class=\"gh-review-mark\" aria-hidden=\"true\">" + (t.review.approved ? "✓" : "!") + "</span><div><b>" + F(i) + "</b><span>" + F(t.review.reason) + "</span></div></div>" : "<div class=\"gh-review is-warn\"><span class=\"gh-review-mark\" aria-hidden=\"true\">…</span><div><b>Modellprüfung steht aus</b><span>Der Plan ist noch nicht bewertet.</span></div></div>", o = (t.branches || []).map((e) => {
		let t = Number(e.risk_level) || 0;
		return "<div class=\"gh-plan-row\"><div class=\"gh-plan-branch\"><b title=\"" + F(e.branch) + "\">" + F(e.branch) + "</b><small>" + F(e.ahead) + " ahead · " + F(e.changed_files) + " Datei(en) · " + F(Ri(e.state)) + "</small></div><span class=\"gh-pill " + (Ai[t] || "is-muted") + "\">Stufe " + F(t) + " · " + F(ki[t] || "?") + "</span>" + (e.pr_number ? "<span class=\"gh-pr-link\">PR #" + F(e.pr_number) + "</span>" : "") + "</div>";
	}).join("");
	e.innerHTML = "<div class=\"gh-plan-head\"><span class=\"gh-pill " + zi(t.state) + "\">" + F(Ri(t.state)) + "</span><span>Basis " + F(t.baseBranch) + " · max " + F(t.maxParallel) + " parallel</span></div>" + a + "<div class=\"gh-plan-list\">" + o + "</div>" + (t.branches?.length ? "" : "<p class=\"gh-empty\">Keine remote Branches im Plan.</p>");
}
async function Vi(e) {
	let t = e?.querySelector(".gh-plan-out");
	if (t) try {
		let n = await L("/api/github/repos/" + encodeURIComponent(e.dataset.id) + "/integration/latest");
		n.run ? (e.dataset.runId = n.run.id, Bi(t, n.run)) : Bi(t, null);
	} catch (e) {
		Bi(t, null), ue(e, "Git-QA-Plan");
	}
}
async function Hi(e) {
	let t = e?.querySelector(".gh-overview");
	if (t) {
		t.innerHTML = "<div class=\"gh-skeleton\" aria-label=\"Branches werden geladen\"><span></span><span></span><span></span></div>";
		try {
			Ii(t, await L("/api/github/repos/" + encodeURIComponent(e.dataset.id) + "/overview")), e.dataset.runId || await Vi(e);
		} catch (e) {
			t.innerHTML = "<p class=\"gh-empty\">Branch-Daten nicht lesbar.</p>", ue(e, "GitHub-Übersicht");
		}
	}
}
async function Ui() {
	try {
		Ni(await L("/api/github/status")), await Promise.all([...document.querySelectorAll(".gh-repo")].map((e) => Hi(e)));
	} catch (e) {
		ue(e, "GitHub-Status");
	}
}
async function Wi() {
	let e = P("gh-available");
	if (e) {
		e.innerHTML = "<p class=\"gh-empty\">Repositories werden geladen …</p>";
		try {
			let t = await L("/api/github/repos");
			e.innerHTML = (t.repos || []).map((e) => "<div class=\"gh-available-row\"><div><b>" + F(e.fullName) + "</b><small>" + (e.private ? "privat" : "öffentlich") + " · " + F(e.defaultBranch) + "</small></div>" + (e.connected ? Si("verbunden", "is-live") : "<button class=\"ghost gh-connect-repo\" data-name=\"" + F(e.fullName) + "\">verbinden</button>") + "</div>").join("") || "<p class=\"gh-empty\">Keine Repositories sichtbar.</p>", t.truncated && (e.innerHTML += "<p class=\"gh-empty\">Liste bei 500 Repositories gekappt.</p>");
		} catch (t) {
			e.innerHTML = "", ue(t, "Repository-Liste");
		}
	}
}
function Gi(e, t, n, r) {
	e.querySelector(".gh-pr-compose")?.remove();
	let i = document.createElement("div");
	i.className = "gh-pr-compose", i.dataset.branch = t, i.dataset.base = n, i.innerHTML = "<div class=\"gh-pr-compose-head\"><b>Pull Request</b><span>" + F(t) + " → " + F(n) + "</span></div><input class=\"gh-pr-title\" value=\"Integration: " + F(t) + "\" aria-label=\"PR-Titel\"><div class=\"gh-pr-compose-actions\"><button class=\"primary gh-pr-save\">PR erstellen</button><button class=\"ghost gh-pr-cancel\">Abbrechen</button></div>";
	let a = r?.closest(".gh-branch-row") || e.querySelector(".gh-branch-table");
	a ? a.after(i) : e.append(i), i.querySelector(".gh-pr-title")?.focus();
}
async function Ki() {
	let e = P("gh-repos"), t = P("gh-available");
	e && t && (P("gh-connect").addEventListener("click", async () => {
		let e = window.open("", "_blank", "width=520,height=720");
		try {
			let t = await L("/api/github/oauth/start", {
				method: "POST",
				headers: Oi,
				body: "{}"
			});
			e && (e.location = t.url), I("GitHub-Fenster geoeffnet; danach „aktualisieren“ druecken");
		} catch (t) {
			e && e.close(), ue(t, "GitHub verbinden");
		}
	}), P("gh-import").addEventListener("click", async () => {
		try {
			I("gh verbunden als " + ((await L("/api/github/connect/gh", {
				method: "POST",
				headers: Oi,
				body: "{}"
			})).login || "github")), await Ui(), await Wi();
		} catch (e) {
			ue(e, "gh verbinden");
		}
	}), P("gh-refresh").addEventListener("click", async () => {
		await Ui(), await Wi();
	}), P("gh-logout").addEventListener("click", async () => {
		try {
			await L("/api/github/logout", {
				method: "POST",
				headers: Oi,
				body: "{}"
			}), t && (t.innerHTML = ""), await Ui(), I("GitHub getrennt");
		} catch (e) {
			ue(e, "GitHub trennen");
		}
	}), P("gh-discover")?.addEventListener("toggle", (e) => {
		e.target.open && Wi();
	}), e.addEventListener("change", async (e) => {
		let t = e.target.closest(".gh-trust");
		if (!t) return;
		let n = t.closest(".gh-repo");
		try {
			await L("/api/github/repos/" + encodeURIComponent(n.dataset.id) + "/trust", {
				method: "POST",
				headers: Oi,
				body: JSON.stringify({ trusted: t.checked })
			});
			let e = n.querySelector(".gh-trust-state");
			e && (e.textContent = t.checked ? "vertraut" : "read-only"), I(t.checked ? "Git-QA vertraut diesem Repository" : "Git-QA bleibt read-only");
		} catch (e) {
			t.checked = !t.checked, ue(e, "Git-QA-Vertrauen");
		}
	}), e.addEventListener("click", async (e) => {
		let t = e.target.closest(".gh-repo");
		if (!t) return;
		let n = t.dataset.id;
		try {
			if (e.target.closest(".gh-add")) {
				let e = t.querySelector(".gh-branch")?.value.trim() || "", r = await L("/api/github/repos/" + encodeURIComponent(n) + "/worktrees", {
					method: "POST",
					headers: Oi,
					body: JSON.stringify({ branch: e })
				}), i = t.querySelector(".gh-details");
				i && (i.open = !0), Ti(t.querySelector(".gh-wt"), r.worktrees), I("Worktree: " + r.worktree.branch);
			} else if (e.target.closest(".gh-list")) {
				let e = await L("/api/github/repos/" + encodeURIComponent(n) + "/worktrees"), r = t.querySelector(".gh-details");
				r && (r.open = !0), Ti(t.querySelector(".gh-wt"), e.worktrees);
			} else if (e.target.closest(".gh-sync")) {
				let r = e.target.closest(".gh-sync");
				r.disabled = !0, r.textContent = "Sync …";
				try {
					await L("/api/github/repos/" + encodeURIComponent(n) + "/sync", {
						method: "POST",
						headers: Oi,
						body: "{}"
					}), await Hi(t), I("Branches synchronisiert");
				} finally {
					r.disabled = !1, r.textContent = "Sync";
				}
			} else if (e.target.closest(".gh-overview-btn")) await Hi(t);
			else if (e.target.closest(".gh-plan")) {
				let e = await L("/api/github/repos/" + encodeURIComponent(n) + "/integration/plan", {
					method: "POST",
					headers: Oi,
					body: JSON.stringify({ maxParallel: 3 })
				});
				t.dataset.runId = e.run.id, Bi(t.querySelector(".gh-plan-out"), e.run), t.querySelector(".gh-plan-out")?.scrollIntoView({
					block: "nearest",
					behavior: "smooth"
				}), I("QA-Plan erstellt");
			} else if (e.target.closest(".gh-run")) {
				let e = t.dataset.runId || "";
				if (!e) {
					I("Erst QA-Plan erstellen");
					return;
				}
				let n = await L("/api/github/integration/" + encodeURIComponent(e) + "/review", {
					method: "POST",
					headers: Oi,
					body: "{}"
				});
				if (Bi(t.querySelector(".gh-plan-out"), n.run), n.run.state !== "approved") {
					ue(Error(n.run.review?.reason || "Modellprüfung nicht bestanden"), "Git-QA-Prüfung");
					return;
				}
				if (!window.confirm("Git-QA jetzt ausführen? Es werden nur neue Integrationsbranches gepusht, nie main geändert.")) return;
				let r = await L("/api/github/integration/" + encodeURIComponent(e) + "/start", {
					method: "POST",
					headers: Oi,
					body: "{}"
				});
				Bi(t.querySelector(".gh-plan-out"), r.run), await Hi(t), I("Git-QA: " + Ri(r.run.state));
			} else if (e.target.closest(".gh-pr")) {
				let n = e.target.closest(".gh-pr");
				Gi(t, n.dataset.branch || "", n.dataset.base || "", n);
			} else if (e.target.closest(".gh-pr-cancel")) e.target.closest(".gh-pr-compose")?.remove();
			else if (e.target.closest(".gh-pr-save")) {
				let r = e.target.closest(".gh-pr-compose"), i = r?.querySelector(".gh-pr-title")?.value.trim() || "";
				if (!i) {
					I("PR-Titel fehlt");
					return;
				}
				let a = await L("/api/github/repos/" + encodeURIComponent(n) + "/pulls", {
					method: "POST",
					headers: Oi,
					body: JSON.stringify({
						head: r.dataset.branch,
						base: r.dataset.base,
						title: i,
						body: "Erstellt aus der Factory-Branch-Übersicht."
					})
				});
				r.remove(), I("PR #" + a.pull.number + " erstellt"), await Hi(t);
			} else if (e.target.closest(".gh-delete-repo")) await Di({
				id: n,
				label: t.querySelector(".gh-repo-title h3")?.textContent || n,
				api: L,
				refresh: Ui,
				toast: I
			});
			else if (e.target.closest(".gh-remove")) {
				let r = e.target.closest(".gh-remove").dataset.path;
				await L("/api/github/repos/" + encodeURIComponent(n) + "/worktrees?path=" + encodeURIComponent(r), { method: "DELETE" });
				let i = await L("/api/github/repos/" + encodeURIComponent(n) + "/worktrees");
				Ti(t.querySelector(".gh-wt"), i.worktrees), I("Worktree entfernt");
			}
		} catch (e) {
			ue(e, "GitHub");
		}
	}), t.addEventListener("click", async (e) => {
		let t = e.target.closest(".gh-connect-repo");
		if (t) try {
			await L("/api/github/repos/connect", {
				method: "POST",
				headers: Oi,
				body: JSON.stringify({ fullName: t.dataset.name })
			}), await Ui(), await Wi(), I("Repository verbunden: " + t.dataset.name);
		} catch (e) {
			ue(e, "Repository verbinden");
		}
	}), await Ui());
}
// factory/ui/config.js
var qi = "";
function Ji(e) {
	let t = Number(e);
	return Number.isFinite(t) ? t === 0 ? "$0" : "$" + (t < .01 ? t.toFixed(4) : t.toFixed(2)) : "?";
}
function Yi(e) {
	return e.free ? "kostenlos" : e.priceIn === null || e.priceIn === void 0 || e.priceOut === null || e.priceOut === void 0 ? "Preis unbekannt" : Ji(e.priceIn) + " / " + Ji(e.priceOut) + " · 1M";
}
function Xi(e) {
	let t = Number(e.weight);
	return Number.isFinite(t) ? t : 1;
}
async function Zi(e) {
	try {
		let t = await L("/api/config"), n = String(t.routeStrategy || "spread"), r = t.providers || [], i = r.find((n) => n.id === (e || t.provider?.id)) || r[0] || {}, a = i.models || [], o = (t.provider?.id === i.id ? t.model : i.defaultModel) || a[0]?.id || "", s = a.find((e) => e.id === o)?.contextWindow, c = i.id === t.provider?.id && t.provider?.baseUrl || i.baseUrl, l = [...new Set(i.keyEnv || [])], u = (i.keyEnv || []).find((e) => t.keys.some((t) => t.name === e && t.set)) || "", d = l.includes(qi) ? qi : u, f = "<option value=\"\"" + (d ? "" : " selected") + ">ohne Key (lokal)</option>" + l.map((e) => {
			let n = t.keys.find((t) => t.name === e) || {
				name: e,
				set: !1,
				count: 0
			};
			return "<option value=\"" + F(e) + "\"" + (e === d ? " selected" : "") + ">" + F(e) + " · " + (n.set ? F(n.source || "gesetzt") : "leer") + "</option>";
		}).join(""), p = (e, t) => {
			let n = Xi(e), r = e.stale === !0, i = r || n <= 0, a = _i(n), o = t ? r ? "nicht gemeldet" : a.off ? "aus" : a.label : "—", s = e.contextWindow ? e.contextWindow + " Kontext" : "Kontext unbekannt";
			return "<div class=\"pool-row" + (t && i ? " is-off" : "") + "\" data-id=\"" + F(e.id) + "\" data-pool=\"" + (t ? "1" : "0") + "\"><span class=\"pool-main\"><b class=\"pool-id\" title=\"" + F(e.id) + "\">" + F(e.id) + "</b><span class=\"pool-meta\">" + F(Yi(e)) + " · " + F(s) + "</span></span><span class=\"pool-state" + (r ? " is-stale" : i ? " is-off" : "") + "\"" + (r ? " title=\"vom Provider nicht mehr gemeldet; + Pool mit Gewicht reaktiviert\"" : "") + ">" + F(o) + "</span><span class=\"pool-act\">" + (t ? "<input class=\"pool-weight\" data-model=\"" + F(e.id) + "\" type=\"number\" min=\"0\" max=\"10\" step=\"0.5\" value=\"" + F(String(n)) + "\" aria-label=\"Gewicht " + F(e.id) + "\"><button class=\"ghost pool-remove\" data-model=\"" + F(e.id) + "\" title=\"aus dem Pool nehmen\">×</button>" : "<button class=\"ghost pool-add\" data-model=\"" + F(e.id) + "\" title=\"in den Pool aufnehmen\">+ Pool</button>") + "</span></div>";
		}, m = (e, t, n) => n.length ? "<div class=\"cfg-pool-group\" data-section=\"" + e + "\" data-group=\"" + F(t) + "\"><div class=\"pool-group-label\">" + F(t) + " · " + n.length + "</div>" + n.map((t) => p(t, e === "pool")).join("") + "</div>" : "", h = (e, t, n) => {
			let r = n.filter((e) => e.free), i = n.filter((e) => !e.free);
			return "<section class=\"pool-section\" data-section=\"" + e + "\"><h3 class=\"pool-title\">" + F(t) + " <span>" + n.length + "</span></h3>" + (n.length ? m(e, "kostenlos", r) + m(e, "bezahlt / Preis unbekannt", i) : "<div class=\"meta\">nichts</div>") + "</section>";
		}, g = {
			models: a,
			filter: "",
			poolTotals: t.poolTotals || null
		}, _ = (e, t) => {
			if (!e) return "Pool gesamt: nicht lesbar";
			let n = "Pool gesamt: " + e.enabled + " / " + e.models + " Modelle routbar · " + e.providers + " Provider · " + e.free + " kostenlos";
			return e.models ? n + " · davon " + (e.activeProviderPool ?? 0) + " in " + (t || e.activeProvider || "diesem Provider") : n + " — kein Modell im Pool; geroutet wird nichts, bis ein Modell über + Pool aufgenommen ist.";
		}, v = (e) => ((e.providers || []).find((e) => e.id === i.id) || {}).models || [], y = (e) => {
			let t = g.filter.trim().toLowerCase();
			return !t || e.id.toLowerCase().includes(t) || Yi(e).toLowerCase().includes(t) || e.free && ("kostenlos".includes(t) || "free".includes(t));
		}, b = (e, t) => L(e, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				provider: i.id,
				...t
			})
		}), x = async (e, t) => {
			try {
				let n = await b("/api/config/models", e);
				return g.models = v(n), g.poolTotals = n.poolTotals || g.poolTotals, w(), I(t), !0;
			} catch (e) {
				return ue(e, "Modell"), !1;
			}
		};
		function S() {
			document.querySelectorAll(".pool-weight").forEach((e) => {
				e.addEventListener("change", async () => {
					let t = e.getAttribute("data-model"), n = e.value.trim(), r = /^\d+(\.\d+)?$/.test(n) ? Number(n) : NaN;
					!Number.isFinite(r) || r < 0 || r > 10 ? (e.value = String(Xi(g.models.find((e) => e.id === t))), I("Gewicht unverändert (0–10): " + t)) : await x({
						model: t,
						weight: r
					}, "Gewicht gespeichert: " + t) || (e.value = String(Xi(g.models.find((e) => e.id === t))));
				});
			}), document.querySelectorAll(".pool-add").forEach((e) => {
				e.addEventListener("click", async () => {
					let t = e.getAttribute("data-model");
					await x({
						model: t,
						pool: !0
					}, "im Pool: " + t);
				});
			}), document.querySelectorAll(".pool-remove").forEach((e) => {
				e.addEventListener("click", async () => {
					let t = e.getAttribute("data-model");
					try {
						let e = await b("/api/config/models/remove", { model: t });
						g.models = v(e), g.poolTotals = e.poolTotals || g.poolTotals, w(), I("aus dem Pool: " + t);
					} catch (e) {
						ue(e, "Entfernen");
					}
				});
			});
		}
		function C() {
			let e = P("cfg-model-list");
			e && (e.innerHTML = g.models.map((e) => {
				let t = [Yi(e), e.contextWindow ? e.contextWindow + " Kontext" : ""].filter(Boolean).join(" · ");
				return "<option value=\"" + F(e.id) + "\">" + F(t) + "</option>";
			}).join(""));
		}
		function w() {
			let e = g.models.filter((e) => e.pool === !0), t = g.models.filter((e) => e.pool !== !0);
			P("cfg-pool-list").innerHTML = h("pool", "im Pool", e.filter(y)) + h("available", "verfügbar", t.filter(y));
			let n = g.models.filter((e) => e.free).length;
			P("cfg-pool-count").textContent = e.length + " im Pool · " + t.length + " verfügbar · " + n + " kostenlos";
			let r = P("cfg-pool-cross");
			r && (r.textContent = _(g.poolTotals, i.name)), C(), S();
		}
		P("drawer-title").textContent = "Modelle & Schlüssel", P("drawer-body").innerHTML = "<div class=\"kv\"><span>Provider</span><span>" + F(i.name || "—") + (i.free ? " · kostenlos" : "") + "</span><span>Modell</span><span>" + F(o) + "</span><span>Keys aktiv</span><span>" + F(String(t.effective)) + "</span></div><h2>Provider</h2><div class=\"cfgbox\"><select id=\"cfg-provider\" aria-label=\"Provider\">" + r.map((e) => "<option value=\"" + F(e.id) + "\"" + (e.id === i.id ? " selected" : "") + (e.retired ? " disabled" : "") + ">" + F(e.name) + (e.retired ? " · stillgelegt" : e.auth === "none" ? " · lokal" : e.available ? " · Key" : " · kein Key") + "</option>").join("") + "</select><input id=\"cfg-model\" list=\"cfg-model-list\" value=\"" + F(o) + "\" placeholder=\"Modellname\"><datalist id=\"cfg-model-list\"></datalist><input id=\"cfg-base\" value=\"" + F(c || "") + "\" placeholder=\"Base-URL (nur custom)\"" + (i.id === "custom" ? "" : " readonly") + "><div class=\"cfgrow\"><button class=\"primary\" id=\"cfg-provider-save\"" + (i.retired ? " disabled" : "") + ">aktivieren</button></div><div class=\"meta\">" + (i.retired ? "stillgelegt, nicht aktivierbar" : i.auth === "none" ? "lokal, kein Key nötig · Erreichbarkeit ungeprüft" : i.available ? "Key vorhanden" : "kein Key hinterlegt") + " · " + (i.free ? "kostenlos" : "kostenpflichtig") + " · " + F(String(s ?? i.contextWindow ?? "?")) + " Kontext" + (i.source ? " · Quelle " + F(Ue(i.source)) : "") + "</div><div class=\"meta\">" + F(i.notes || "") + "</div>" + (t.modelValid === !1 && i.id === t.provider?.id ? "<div class=\"meta\">Modell nicht im Pool; aktiv ist " + F(t.model) + "</div>" : "") + "</div><h2>Modell-Pool</h2><div class=\"cfgbox\"><div class=\"cfgrow\"><button class=\"primary\" id=\"cfg-models-fetch\"" + (i.retired ? " disabled" : "") + ">Modelle laden (live)</button><span class=\"meta\" id=\"cfg-pool-count\">" + F(String(a.length)) + " im Katalog</span></div><p class=\"meta\">„Modelle laden“ fragt den Anbieter. In den Pool kommt ein Modell erst über <b>+ Pool</b>. Gewicht 0 pausiert, 1 ist neutral, 10 ist das Maximum. Geroutet wird nur, was im Pool liegt und Gewicht &gt; 0 hat. Preise erscheinen, wenn der Anbieter sie liefert; kostenlos ist eine eigene Kategorie.</p><div class=\"cfgrow\"><label class=\"meta\" for=\"cfg-strategy\">Router</label><select id=\"cfg-strategy\" aria-label=\"Router-Strategie\"><option value=\"spread\"" + (n === "spread" ? " selected" : "") + ">gestreut — Pool aller Provider</option><option value=\"pinned\"" + (n === "pinned" ? " selected" : "") + ">fest — Modell im aktiven Provider</option></select></div><p class=\"meta\">gestreut verteilt auf den Pool aller Provider. fest hält das Modell oben. Ein festes Job-Modell gewinnt weiterhin.</p><p class=\"meta\" id=\"cfg-pool-cross\">" + F(_(g.poolTotals, i.name)) + "</p><div class=\"cfg-add\"><div class=\"pool-group-label\">Modell manuell hinzufügen</div><input id=\"cfg-new-model\" placeholder=\"Modellname, z. B. anbieter/modell\" autocomplete=\"off\"><input id=\"cfg-new-ctx\" type=\"number\" min=\"1\" placeholder=\"Kontextfenster (optional)\"><label class=\"meta\"><input id=\"cfg-new-free\" type=\"checkbox\"> kostenlos</label><div class=\"cfgrow\"><button class=\"ghost\" id=\"cfg-model-add\">hinzufügen</button></div></div><input id=\"cfg-model-filter\" placeholder=\"Pool filtern (Name, Preis, kostenlos)\" autocomplete=\"off\"><div id=\"cfg-pool-list\" class=\"pool-list\"></div></div>" + ji() + "<h2 id=\"model-keys\">Schlüssel</h2><p class=\"meta\">Schlüssel gehören zum Modellbestand: hier setzen, testen und entfernen. Der Strom zeigt nur Key-Ereignisse als Miniatur; die Vorschau liegt in der Routing-Bühne.</p><div class=\"hist\">" + t.keys.map((e) => "<div class=\"hist-row\"><b>" + F(e.name) + "</b><span>" + (e.set ? "gesetzt" : e.blocked ? "blockiert" : "leer") + "</span><span>" + F(Ue(e.source)) + "</span><span>" + F(String(e.count)) + "</span></div>").join("") + "</div><h2>Setzen</h2><div class=\"cfgbox\"><select id=\"cfg-name\" aria-label=\"Schlüsselname\">" + f + "</select><div id=\"cfg-key-list\" class=\"key-list\"></div><input id=\"cfg-value\" type=\"password\" autocomplete=\"off\" placeholder=\"Ein Key pro Feld\"><div class=\"cfgrow\"><button class=\"primary\" id=\"cfg-add\">+ ADD</button><button class=\"ghost\" id=\"cfg-test\">testen</button><button class=\"ghost\" id=\"cfg-del\">Feld leeren</button></div><div class=\"meta\" id=\"cfg-key-hint\"></div><pre id=\"cfg-out\" class=\"meta\"></pre></div><div class=\"meta\" style=\"margin-top:10px\">Angezeigt werden nur die gespeicherten Schlüssel, keine fremden Umgebungswerte. „testen“ ist ein echter Aufruf: Modelle plus ein Token; ein eingetippter Wert wird geprüft und nicht gespeichert. Werte erscheinen nie.</div>", P("drawer").classList.add("open"), P("drawer").setAttribute("aria-hidden", "false"), w();
		let T = P("cfg-out");
		P("cfg-provider").addEventListener("change", () => Zi(P("cfg-provider").value)), P("cfg-provider-save").addEventListener("click", async () => {
			let e = P("cfg-provider").value, t = P("cfg-model").value.trim(), n = P("cfg-base").value.trim();
			try {
				let r = await L("/api/config/provider", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						provider: e,
						model: t,
						baseUrl: e === "custom" ? n : ""
					})
				});
				I(r.blocked ? "Gespeichert, aber die Umgebung überschreibt: " + r.active : r.routable === !1 ? "Provider aktiv, Modell aber pausiert (Gewicht 0): " + r.active : "Provider aktiv: " + r.active), Zi(e);
			} catch (e) {
				ue(e, "Provider");
			}
		}), P("cfg-strategy").addEventListener("change", async () => {
			let e = P("cfg-strategy").value;
			try {
				let t = await L("/api/config/strategy", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ strategy: e })
				});
				I(t.blocked ? "Gespeichert, aber die Umgebung überschreibt: " + t.strategy : "Router: " + t.strategy), Zi(i.id);
			} catch (e) {
				ue(e, "Router-Strategie");
			}
		}), P("cfg-models-fetch").addEventListener("click", async () => {
			let e = P("cfg-models-fetch");
			e.disabled = !0, e.textContent = "lade Modelle …";
			try {
				let e = await b("/api/config/models/fetch");
				g.models = v(e), w();
				let t = e.fetched, n = t.stale ? ", " + t.stale + " nicht mehr gemeldet" : "";
				I("Live: " + t.total + " gemeldet (" + t.added + " neu, " + t.updated + " aktualisiert" + n + ") · " + t.pool + " im Pool");
			} catch (e) {
				ue(e, "Fetch");
			} finally {
				e.disabled = !1, e.textContent = "Modelle laden (live)";
			}
		}), P("cfg-model-add").addEventListener("click", async () => {
			let e = P("cfg-new-model").value.trim();
			if (!e) {
				I("Modell-ID fehlt");
				return;
			}
			let t = Number(P("cfg-new-ctx").value);
			await x({
				model: e,
				pool: !0,
				...Number.isFinite(t) && t > 0 ? { contextWindow: t } : {},
				free: P("cfg-new-free").checked
			}, "im Pool: " + e) && (P("cfg-new-model").value = "");
		}), P("cfg-model-filter").addEventListener("input", () => {
			g.filter = P("cfg-model-filter").value, w();
		});
		let E = () => {
			let e = P("cfg-name").value;
			qi = e;
			let n = (t.keys || []).find((t) => t.name === e) || {}, r = Number(n.overlayCount || 0), a = Math.min(10, Number(i.total || 0)), o = P("cfg-key-list"), s = [];
			for (let e = 0; e < r; e += 1) s.push("<span class=\"key-chip\">Key " + (e + 1) + "<button type=\"button\" data-key-remove=\"" + e + "\" title=\"Schlüssel " + (e + 1) + " entfernen\">×</button></span>");
			r || s.push("<span class=\"key-chip empty\">keine gespeicherten Schlüssel</span>"), o.innerHTML = s.join(""), o.querySelectorAll("[data-key-remove]").forEach((t) => {
				t.addEventListener("click", async () => {
					let n = Number(t.getAttribute("data-key-remove"));
					if (e) try {
						await L("/api/config/key/remove", {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({
								name: e,
								index: n
							})
						}), qi = e, I("Schlüssel " + (n + 1) + " entfernt: " + e), Zi(i.id);
					} catch (e) {
						ue(e, "Key entfernen");
					}
				});
			}), P("cfg-key-hint").textContent = a >= 10 ? "Mehr als 10 Schlüssel pro Provider gehen nicht (" + r + " in diesem Feld). Entferne zuerst einen." : r + " gespeicherte Schlüssel in diesem Feld · " + a + " / 10 pro Provider · ein Schlüssel pro Feld.", P("cfg-add").disabled = a >= 10;
		};
		E(), P("cfg-name").addEventListener("change", E), P("cfg-add").addEventListener("click", async () => {
			let e = P("cfg-name").value;
			if (!e) {
				I("Kein Key-Name ausgewählt");
				return;
			}
			let t = P("cfg-value").value.trim();
			if (!t) I("Wert fehlt");
			else try {
				await L("/api/config/key/add", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						name: e,
						value: t
					})
				}), P("cfg-value").value = "", qi = e, I("hinzugefügt: " + e), Zi(i.id);
			} catch (e) {
				ue(e, "Key hinzufuegen");
			}
		}), P("cfg-test").addEventListener("click", async () => {
			let e = P("cfg-name").value;
			T.textContent = "teste " + e + " …";
			try {
				let t = P("cfg-value").value.trim(), n = {
					name: e,
					provider: i.id,
					model: P("cfg-model").value.trim()
				};
				t && (n.value = t);
				let r = await L("/api/config/test", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(n)
				});
				T.textContent = "Prüfung: " + Ge(r.verdict) + (r.source ? " · " + Ue(r.source) : ""), console.info("Key-Prüfung", e, r.checks);
			} catch (e) {
				T.textContent = "Prüfung nicht möglich", ue(e, "Schlüssel");
			}
		}), P("cfg-del").addEventListener("click", async () => {
			let e = P("cfg-name").value;
			if (!e) I("Kein Key-Name ausgewählt");
			else try {
				await L("/api/config/key/" + encodeURIComponent(e), { method: "DELETE" }), I("entfernt: " + e), Zi();
			} catch (e) {
				ue(e, "Entfernen");
			}
		}), Ki();
	} catch (e) {
		ue(e, "Konfiguration nicht lesbar");
	}
}
// factory/web/GithubPanel.jsx
function Qi({ store: e }) {
	let t = (0, _.useRef)(null);
	return (0, _.useEffect)(() => {
		let n = t.current;
		if (n) return n.innerHTML = ji({ heading: !1 }), Ki().catch((t) => {
			e.showToast?.("GitHub nicht lesbar: " + (t?.message || t));
		}), () => {
			n.innerHTML = "";
		};
	}, [e]), /* @__PURE__ */ (0, U.jsx)("div", {
		className: "l4-github",
		ref: t
	});
}
// factory/ui/progression.js
function K(e = null) {
	let t = /* @__PURE__ */ new Map(), n = /* @__PURE__ */ new Map();
	if (!e || typeof e != "object") return {
		byAgent: t,
		byRole: n,
		swarm: null,
		calibration: null,
		recentImpulses: []
	};
	for (let [n, r] of Object.entries(e.agents || {})) t.set(n, r);
	for (let [t, r] of Object.entries(e.roles || {})) n.set(t, r);
	return {
		byAgent: t,
		byRole: n,
		swarm: e.swarm || null,
		calibration: e.calibration || null,
		recentImpulses: Array.isArray(e.recentImpulses) ? e.recentImpulses : [],
		recentActivations: Array.isArray(e.recentActivations) ? e.recentActivations : []
	};
}
function $i(e = null) {
	let t = [
		"arc-pulse",
		"ember-burst",
		"crystal-orbit",
		"prism-wave",
		"rune-flash",
		"void-ripple"
	], n = [
		"ring",
		"hex",
		"star",
		"wave",
		"spark",
		"shield"
	], r = [
		"dashed",
		"dotted",
		"solid",
		"orbit"
	], i = e && typeof e == "object" ? e : {}, a = (e) => /^#[0-9a-f]{6}$/i.test(String(e || ""));
	return {
		preset: t.includes(i.preset) ? i.preset : "crystal-orbit",
		auraShape: n.includes(i.auraShape) ? i.auraShape : "ring",
		trailStyle: r.includes(i.trailStyle) ? i.trailStyle : "orbit",
		primaryColor: a(i.primaryColor) ? String(i.primaryColor) : "#38bdf8",
		secondaryColor: a(i.secondaryColor) ? String(i.secondaryColor) : "#a855f7",
		durationMs: Math.max(700, Math.min(4500, Number(i.durationMs) || 1700)),
		particleCount: Math.max(2, Math.min(8, Number(i.particleCount) || 4)),
		intensity: Math.max(1, Math.min(3, Number(i.intensity) || 2)),
		label: String(i.label || "Skill-Aura").slice(0, 32)
	};
}
function ea(e, t = [], n = null, r = [], i = Date.now()) {
	if (!e) return [];
	let a = 6800, o = /* @__PURE__ */ new Map(), s = (e) => {
		if (!e) return;
		let t = String(e.skillKey || e.skillName || "").trim();
		if (!t) return;
		let n = $i(e.animationSpec);
		o.has(t) || o.set(t, {
			skillId: e.skillId || null,
			skillKey: e.skillKey || t,
			skillName: e.skillName || t,
			level: Number(e.level || 1),
			isSecretPower: !!e.isSecretPower,
			matchReason: e.matchReason || "",
			animationSpec: n,
			createdAt: e.createdAt || null
		});
	};
	for (let n of t || []) {
		if (String(n.jobKind || "work") === "skill_outjob" || !(n.agentId && n.agentId === e.id || !n.agentId && n.role === e.role)) continue;
		let t = n.state === "running" || n.state === "queued", r = n.finishedAt ? new Date(n.finishedAt).getTime() : 0, o = r > 0 && i - r < a;
		if (t || o) for (let e of n.activatedSkills || []) s(e);
	}
	for (let t of [...r || []].reverse()) {
		if (String(t?.type || "") !== "skill.activated") continue;
		let n = t.payload && typeof t.payload == "object" ? t.payload : t;
		if (!(n.agentId && n.agentId === e.id || !n.agentId && n.role === e.role)) continue;
		let r = t.t ? new Date(t.t).getTime() : i;
		Number.isFinite(r) && i - r < a && s(n);
	}
	for (let t of n?.recentActivations || []) {
		if (!(t.agentId && t.agentId === e.id || !t.agentId && t.role === e.role)) continue;
		let n = t.createdAt ? new Date(t.createdAt).getTime() : 0;
		n > 0 && i - n < a && s(t);
	}
	return [...o.values()].slice(0, 3);
}
function ta(e, t, n, r = 46) {
	if (e === "hex") return Array.from({ length: 6 }, (e, i) => {
		let a = Math.PI / 3 * i - Math.PI / 6;
		return `${i === 0 ? "M" : "L"} ${(t + Math.cos(a) * r).toFixed(1)} ${(n + Math.sin(a) * r).toFixed(1)}`;
	}).join(" ") + " Z";
	if (e === "star") return Array.from({ length: 12 }, (e, i) => {
		let a = i % 2 == 0 ? r + 4 : r - 7, o = Math.PI / 6 * i - Math.PI / 2;
		return `${i === 0 ? "M" : "L"} ${(t + Math.cos(o) * a).toFixed(1)} ${(n + Math.sin(o) * a).toFixed(1)}`;
	}).join(" ") + " Z";
	if (e === "shield") {
		let e = r * .86, i = r * .96;
		return `M ${t} ${(n - i).toFixed(1)} L ${(t + e).toFixed(1)} ${(n - i * .45).toFixed(1)} L ${(t + e * .78).toFixed(1)} ${(n + i * .55).toFixed(1)} L ${t} ${(n + i).toFixed(1)} L ${(t - e * .78).toFixed(1)} ${(n + i * .55).toFixed(1)} L ${(t - e).toFixed(1)} ${(n - i * .45).toFixed(1)} Z`;
	}
	return e === "spark" ? Array.from({ length: 8 }, (e, i) => {
		let a = i % 2 == 0 ? r + 6 : r - 11, o = Math.PI / 4 * i;
		return `${i === 0 ? "M" : "L"} ${(t + Math.cos(o) * a).toFixed(1)} ${(n + Math.sin(o) * a).toFixed(1)}`;
	}).join(" ") + " Z" : "";
}
function na(e = null, t = []) {
	let n = e?.swarm || {}, r = (t || []).filter((e) => e.jobsTotal > 0 || e.xp > 0);
	return {
		totalXp: Number(n.totalXp || 0),
		avgLevel: Number(n.avgLevel || 1),
		cleanJobs: Number(n.cleanJobs || 0),
		receiptChains: Number(n.receiptChains || 0),
		missionStages: Number(n.missionStages || 0),
		failedExperiences: Number(n.failedExperiences || 0),
		activeRoles: Number(n.activeRoles || r.length),
		skillsCount: Number(n.skillsCount || 0),
		secretPowers: Number(n.secretPowers || 0),
		fusionReadyAgents: Number(n.fusionReadyAgents || 0),
		calibrationBasis: e?.calibration?.basis || "default_baseline",
		thresholds: e?.calibration?.thresholds || [
			0,
			40,
			140,
			320
		]
	};
}
// factory/web/drawers/common.jsx
function ra({ spec: e, craftedBy: t }) {
	let n = $i(e), r = ta(n.auraShape, 12, 12, 8.5);
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		className: `skill-fx-preview preset-${n.preset}`,
		style: {
			"--fx-c1": n.primaryColor,
			"--fx-c2": n.secondaryColor,
			"--fx-dur": `${n.durationMs}ms`
		},
		children: [
			/* @__PURE__ */ (0, U.jsxs)("svg", {
				width: "16",
				height: "16",
				viewBox: "0 0 24 24",
				"aria-hidden": "true",
				style: { flex: "none" },
				children: [r ? /* @__PURE__ */ (0, U.jsx)("path", {
					d: r,
					fill: "none",
					stroke: n.primaryColor,
					strokeWidth: "2"
				}) : /* @__PURE__ */ (0, U.jsx)("circle", {
					cx: "12",
					cy: "12",
					r: "8",
					fill: "none",
					stroke: n.primaryColor,
					strokeWidth: "2"
				}), /* @__PURE__ */ (0, U.jsx)("circle", {
					cx: "12",
					cy: "12",
					r: "3",
					fill: n.secondaryColor
				})]
			}),
			/* @__PURE__ */ (0, U.jsxs)("span", { children: [
				n.label,
				" (",
				n.preset,
				")"
			] }),
			t === "outjob_model" ? /* @__PURE__ */ (0, U.jsx)("span", {
				className: "skill-outjob-tag",
				children: "Outjob"
			}) : null
		]
	});
}
function ia({ role: e, owner: t }) {
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "dossier",
		children: [/* @__PURE__ */ (0, U.jsx)(hn, {
			role: e,
			size: 46
		}), /* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("span", {
			className: "dossier-name",
			children: V(e)
		}), t ? /* @__PURE__ */ (0, U.jsxs)("span", {
			className: "dossier-role",
			children: ["Geführt von ", V(t)]
		}) : null] })]
	});
}
// factory/web/drawers/JobDossier.jsx
function aa({ job: e, store: t }) {
	let [n, r] = (0, _.useState)(!1), i = String(e.jobKind || "work") === "skill_outjob", a = Array.isArray(e.activatedSkills) ? e.activatedSkills : [], o = !i && e.state === "complete" && Number(e.exit || 0) === 0 && !!t?.triggerSkillOutjob, s = async () => {
		if (t?.triggerSkillOutjob && !n) {
			r(!0);
			try {
				await t.triggerSkillOutjob(e.id, { force: !0 });
			} catch (e) {
				t.showToast?.("Fehler: " + e.message);
			} finally {
				r(!1);
			}
		}
	}, c = [
		["Zustand", tn(e).label],
		...i ? [["Art", "Arbeit an einer Fähigkeit"]] : [],
		["Stimme", e.model ? String(e.model).split("/").pop() : "noch nicht gewählt"],
		["Begonnen", Re(e.createdAt)],
		["Beendet", Re(e.finishedAt)],
		...e.error ? [["Was schiefging", String(e.error)]] : [],
		["Arbeitsregel", e.contractError ? "verletzt" : e.contract ? "eingehalten" : "nicht vereinbart"]
	];
	return /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
		/* @__PURE__ */ (0, U.jsx)(ia, {
			role: e.role,
			owner: ""
		}),
		[
			"complete",
			"blocked",
			"failed",
			"cancelled"
		].includes(String(e.state || e.status)) ? /* @__PURE__ */ (0, U.jsx)("div", {
			className: "job-report-open-row",
			children: /* @__PURE__ */ (0, U.jsx)("button", {
				type: "button",
				className: "ghost job-report-open",
				id: "job-report-open",
				onClick: () => t.openJobReport?.(e.id)?.catch?.(() => {}),
				children: "Werkbericht öffnen"
			})
		}) : null,
		/* @__PURE__ */ (0, U.jsx)("div", {
			className: "kv",
			children: c.map(([e, t]) => /* @__PURE__ */ (0, U.jsxs)(_.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("span", { children: e }), /* @__PURE__ */ (0, U.jsx)("span", {
				className: e === "Fehler" ? "bad" : void 0,
				children: t
			})] }, e))
		}),
		a.length ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("h2", { children: "⚡ Fähigkeit aktiviert (Skill-Injekt)" }), /* @__PURE__ */ (0, U.jsx)("div", {
			className: "job-activated-list",
			children: a.map((e, t) => {
				let n = $i(e.animationSpec);
				return /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "job-activated-card",
					style: {
						"--fx-c1": n.primaryColor,
						"--fx-c2": n.secondaryColor,
						"--fx-dur": `${n.durationMs}ms`
					},
					children: [
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "job-activated-head",
							children: [/* @__PURE__ */ (0, U.jsxs)("b", { children: [
								"⚡ Fähigkeit aktiviert: ",
								e.skillName,
								" (Lv.",
								e.level || 1,
								")"
							] }), e.matchReason ? /* @__PURE__ */ (0, U.jsx)("span", {
								className: "job-activated-pill",
								children: e.matchReason
							}) : null]
						}),
						/* @__PURE__ */ (0, U.jsx)(ra, {
							spec: n,
							craftedBy: e.isSecretPower ? "secret" : ""
						}),
						e.directive ? /* @__PURE__ */ (0, U.jsx)("div", {
							className: "skill-card-directive",
							children: e.directive
						}) : null
					]
				}, e.skillKey || e.skillName || t);
			})
		})] }) : null,
		o ? /* @__PURE__ */ (0, U.jsx)("div", {
			style: { margin: "6px 0 12px" },
			children: /* @__PURE__ */ (0, U.jsx)("button", {
				type: "button",
				className: "ghost",
				disabled: n,
				onClick: s,
				children: n ? "⚒ Skill-Outjob wird gestartet…" : "⚒ Skill-Outjob jetzt ausführen"
			})
		}) : null,
		/* @__PURE__ */ (0, U.jsx)("h2", { children: "Auftrag" }),
		/* @__PURE__ */ (0, U.jsx)("pre", { children: e.task || "" }),
		e.context ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("h2", { children: "Mitgegeben" }), /* @__PURE__ */ (0, U.jsx)("pre", { children: String(e.context).slice(0, 4e3) })] }) : null,
		e.contractError ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("h2", { children: "Arbeitsregel" }), /* @__PURE__ */ (0, U.jsx)("p", {
			className: "meta",
			title: String(e.contractError),
			children: "Die vereinbarte Arbeitsregel wurde nicht eingehalten."
		})] }) : null,
		/* @__PURE__ */ (0, U.jsx)("h2", { children: "Ergebnis" }),
		/* @__PURE__ */ (0, U.jsx)("pre", { children: e.resultPreview || "(kein Ergebnis)" })
	] });
}
// factory/web/drawers/AgentDossier.jsx
function oa({ agent: e, skillPool: t, store: n }) {
	let [r, i] = (0, _.useState)(""), [a, o] = (0, _.useState)(!1);
	if (!t) return null;
	let s = Math.max(4, Math.min(6, Number(t.capacity || 4))), c = Number(t.used || 0), l = Array.isArray(t.skills) ? t.skills : [], u = Array.isArray(t.preferredDirections) ? t.preferredDirections : [], d = Array.isArray(t.fusionCandidates) ? t.fusionCandidates : [], f = t.workMetrics || {}, p = Array.isArray(t.comboStats) ? t.comboStats : [], m = Number(t.skillFrequencyBoost ?? f.skillFrequencyBoost ?? 1), h = {
		"design-editor": "Design-Editor (Canvas & React)",
		"engine-editor": "Engine-Editor (Runtime & State)",
		"orchestrator-command": "Orchestrator (Delegation & Spawn)",
		"team-lead-design": "Team-Lead · Design",
		"team-lead-engine": "Team-Lead · Engine",
		"team-lead-qa": "Team-Lead · Prüfung",
		"atomizer-role": "Atomizer (Schnitt)",
		"compress-role": "Compressor (Kontext)",
		"distill-role": "Distill (Destillat)"
	}[t.specialization || f.specialization] || "", g = f.trendState === "rising" ? "steigend" : f.trendState === "declining" ? "fallend" : f.trackedRuns >= 2 ? "flach" : "neu", v = async (t) => {
		if (n?.fuseAgentSkills && !r) {
			i(t.id || "fuse");
			try {
				await n.fuseAgentSkills(e.id, t.skillIds);
			} catch (e) {
				n.showToast?.("Fehler: " + e.message);
			} finally {
				i("");
			}
		}
	};
	return /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
		/* @__PURE__ */ (0, U.jsxs)("div", {
			className: "skill-section-head",
			children: [/* @__PURE__ */ (0, U.jsxs)("h2", { children: [
				"Skill-Pool (",
				c,
				" / ",
				s,
				" Slots voll)"
			] }), /* @__PURE__ */ (0, U.jsx)("button", {
				type: "button",
				className: "ghost skill-autofuse-toggle" + (t.autoFuse ? " on" : ""),
				disabled: a,
				onClick: async () => {
					if (n?.toggleAgentAutoFuse && !a) {
						o(!0);
						try {
							await n.toggleAgentAutoFuse(e.id, !t.autoFuse);
						} catch (e) {
							n.showToast?.("Fehler: " + e.message);
						} finally {
							o(!1);
						}
					}
				},
				children: t.autoFuse ? "Bündeln: an" : "Bündeln: aus"
			})]
		}),
		/* @__PURE__ */ (0, U.jsxs)("div", {
			className: "skill-telemetry-bar",
			"aria-label": "Arbeits-Telemetrie und Skill-Frequenz",
			children: [
				h ? /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "skill-telem-cell",
					children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Bereich" }), /* @__PURE__ */ (0, U.jsx)("b", { children: h })]
				}) : null,
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "skill-telem-cell",
					children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Ausbeute" }), /* @__PURE__ */ (0, U.jsxs)("b", { children: [
						"Qualität ",
						Math.round((f.medianQuality ?? .5) * 100),
						" %, sparsam ",
						Math.round((f.medianEfficiency ?? .5) * 100),
						" %"
					] })]
				}),
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "skill-telem-cell",
					children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Tendenz" }), /* @__PURE__ */ (0, U.jsxs)("b", {
						className: f.stagnating ? "is-warn" : f.trendState === "rising" ? "is-good" : "",
						children: [g, f.trackedRuns >= 2 ? ` (${f.trendDelta >= 0 ? "+" : ""}${Number(f.trendDelta || 0).toFixed(2)})` : ""]
					})]
				}),
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "skill-telem-cell",
					children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Wirkung" }), /* @__PURE__ */ (0, U.jsx)("b", {
						className: m > 1 ? "is-boost" : "",
						children: m > 1 ? "wirkt häufiger" : "wirkt wie gewohnt"
					})]
				})
			]
		}),
		u.length ? /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "skill-dir-row",
			"aria-label": "Bevorzugte Skill-Richtungen",
			children: [/* @__PURE__ */ (0, U.jsx)("span", {
				className: "skill-dir-kicker",
				children: "Stärken:"
			}), u.map((e) => /* @__PURE__ */ (0, U.jsxs)("span", {
				className: "skill-dir-badge",
				children: [
					e.icon,
					" ",
					e.label
				]
			}, e.id))]
		}) : null,
		/* @__PURE__ */ (0, U.jsx)("div", {
			className: "skill-grid",
			children: Array.from({ length: s }, (e, t) => {
				let n = l[t];
				if (!n) return /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "skill-card is-empty",
					children: [/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "skill-card-head",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "skill-card-icon",
							children: "+"
						}), /* @__PURE__ */ (0, U.jsxs)("b", { children: ["Leerer Slot ", t + 1] })]
					}), /* @__PURE__ */ (0, U.jsx)("div", {
						className: "meta",
						children: "Frei für den nächsten Lernimpuls"
					})]
				}, `empty-${t}`);
				let r = Math.max(4, Math.min(100, Number(n.progressPct || 0))), i = $i(n.animationSpec), a = n.lastActivatedAt ? new Date(n.lastActivatedAt).getTime() : 0, o = a > 0 && Date.now() - a < 3e4, s = Array.isArray(n.triggers) ? n.triggers.slice(0, 4) : [];
				return /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "skill-card" + (n.isSecretPower ? " is-secret" : "") + (o ? " is-activated" : ""),
					style: {
						"--fx-c1": i.primaryColor,
						"--fx-c2": i.secondaryColor,
						"--fx-dur": `${i.durationMs}ms`
					},
					children: [
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "skill-card-head",
							children: [
								/* @__PURE__ */ (0, U.jsx)("span", {
									className: "skill-card-icon",
									children: n.icon || "◆"
								}),
								/* @__PURE__ */ (0, U.jsx)("b", {
									title: n.name,
									children: n.name
								}),
								n.isWorkstyle ? /* @__PURE__ */ (0, U.jsx)("span", {
									className: "skill-workstyle-tag",
									children: "Arbeitsweise"
								}) : null,
								/* @__PURE__ */ (0, U.jsxs)("span", {
									className: "skill-lvl-tag",
									children: ["Stufe ", n.level]
								})
							]
						}),
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "skill-card-meta",
							children: [
								n.originWork,
								" · Nutzen ",
								Math.round(Number(n.utilityScore ?? .5) * 100),
								" % · ",
								n.activationCount || 0,
								"× gewirkt"
							]
						}),
						/* @__PURE__ */ (0, U.jsx)(ra, {
							spec: i,
							craftedBy: n.craftedBy
						}),
						s.length ? /* @__PURE__ */ (0, U.jsx)("div", {
							className: "skill-trigger-row",
							children: s.map((e) => /* @__PURE__ */ (0, U.jsx)("span", {
								className: "skill-trigger-pill",
								children: e
							}, e))
						}) : null,
						n.directive ? /* @__PURE__ */ (0, U.jsx)("div", {
							className: "skill-card-directive",
							children: n.directive
						}) : null,
						n.isSecretPower && n.fusedFrom?.length ? /* @__PURE__ */ (0, U.jsxs)("div", {
							className: "skill-secret-src",
							children: ["Bund: ", n.fusedFrom.join(" + ")]
						}) : null,
						/* @__PURE__ */ (0, U.jsx)("div", {
							className: "xp-bar skill-xp-bar",
							title: `${r}% bis Lv.${n.level + 1}`,
							children: /* @__PURE__ */ (0, U.jsx)("i", { style: { width: `${r}%` } })
						}),
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "skill-card-foot",
							children: [/* @__PURE__ */ (0, U.jsxs)("span", { children: [
								n.xp,
								" von ",
								n.nextXp,
								" EP"
							] }), /* @__PURE__ */ (0, U.jsx)("span", { children: n.domainLabel || n.domain })]
						})
					]
				}, n.id || n.skillKey);
			})
		}),
		/* @__PURE__ */ (0, U.jsxs)("div", {
			className: "skill-fusion-box" + (t.fusionReady ? " is-ready" : ""),
			children: [/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "skill-fusion-head",
				children: [/* @__PURE__ */ (0, U.jsx)("b", { children: "Meisterkräfte bündeln" }), /* @__PURE__ */ (0, U.jsx)("span", {
					className: "meta",
					children: t.fusionReady ? "Redundanzen oder Synergien bereit" : d.length ? "Kompatible Skills können gebündelt werden" : "Mind. 2 verwandte Skills nötig"
				})]
			}), d.length ? d.slice(0, 3).map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "skill-fusion-row",
				children: [/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "skill-fusion-info",
					children: [/* @__PURE__ */ (0, U.jsxs)("b", { children: [
						e.targetName,
						" · Stufe ",
						e.resultingLevel
					] }), /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "meta",
						children: [
							e.sourceNames.join(" + "),
							" · ",
							e.reason,
							" · +",
							e.freedSlots || 1,
							" Slot frei"
						]
					})]
				}), /* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "primary skill-fuse-btn",
					disabled: !!r,
					onClick: () => v(e),
					children: r === e.id ? "Fusioniert…" : "Fusionieren"
				})]
			}, e.id)) : /* @__PURE__ */ (0, U.jsx)("div", {
				className: "meta",
				children: "Noch keine passenden Skill-Paare im Pool."
			})]
		}),
		p.length ? /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "skill-combo-box",
			children: [/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "skill-fusion-head",
				children: [/* @__PURE__ */ (0, U.jsx)("b", { children: "Bewährte Kombinationen" }), /* @__PURE__ */ (0, U.jsx)("span", {
					className: "meta",
					children: "nach Qualität und Sparsamkeit geordnet"
				})]
			}), p.slice(0, 4).map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "skill-combo-row",
				children: [/* @__PURE__ */ (0, U.jsx)("b", { children: Array.isArray(e.skillNames) && e.skillNames.length ? e.skillNames.join(" + ") : e.comboKey }), /* @__PURE__ */ (0, U.jsxs)("span", { children: [
					e.samples,
					"× gelaufen · Qualität ",
					Math.round((e.avgQuality ?? .5) * 100),
					"%, Sparsamkeit ",
					Math.round((e.avgEfficiency ?? .5) * 100),
					"%"
				] })]
			}, e.comboKey))]
		}) : null
	] });
}
var sa = {
	active: "im Dienst",
	retired: "im Ruhestand",
	blocked: "blockiert",
	failed: "gescheitert"
};
function ca({ payload: e, jobs: t, store: n }) {
	let { agent: r, history: i, progData: a } = e, o = a?.profile || null, s = o?.skillPool || null, c = a?.calibration || {}, l = o?.stats || {}, u = o?.receiptSummary || {}, d = Array.isArray(o?.history) ? o.history.slice(0, 25) : [], f = o ? o.nextThreshold !== null && o.nextThreshold !== void 0 ? Math.max(2, Math.min(100, Number(o.progressPct || 0))) : 100 : 0, p = o ? o.nextThreshold !== null && o.nextThreshold !== void 0 ? `Noch ${Ve(Math.max(0, Number(o.nextThreshold) - Number(o.xp)))} EP bis zur nächsten Stufe` : "Höchste Stufe erreicht" : "", m = [
		["Zustand", sa[String(r.state || "").toLowerCase()] || "im Dienst"],
		["Seit", Re(r.createdAt)],
		["Ruhe seit", Re(r.retiredAt)],
		["Aufträge", String(r.jobs || 0)]
	];
	return /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
		/* @__PURE__ */ (0, U.jsx)(ia, {
			role: r.role,
			owner: r.owner
		}),
		/* @__PURE__ */ (0, U.jsx)("div", {
			className: "kv",
			children: m.map(([e, t]) => /* @__PURE__ */ (0, U.jsxs)(_.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("span", { children: e }), /* @__PURE__ */ (0, U.jsx)("span", { children: t })] }, e))
		}),
		/* @__PURE__ */ (0, U.jsx)(oa, {
			agent: r,
			skillPool: s,
			store: n
		}),
		/* @__PURE__ */ (0, U.jsx)("h2", { children: "Progression & Erfahrung" }),
		o ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "kv",
				children: [
					/* @__PURE__ */ (0, U.jsx)("span", { children: "Rang" }),
					/* @__PURE__ */ (0, U.jsxs)("span", { children: [
						"Stufe ",
						o.level,
						" / 4"
					] }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: "XP" }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: p }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: "Leistungsbilanz" }),
					/* @__PURE__ */ (0, U.jsxs)("span", { children: [
						l.cleanJobs || 0,
						" sauber · ",
						l.warnJobs || 0,
						" mit Nacharbeit (-XP) · ",
						l.failedExperiences || 0,
						" Fehler"
					] }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: "Muster-Bias" }),
					/* @__PURE__ */ (0, U.jsxs)("span", { children: [
						Number(o.activeBiasScore || 0).toFixed(1),
						" (",
						(o.biases || []).filter((e) => e.streak > 0).length,
						" aktiv)"
					] }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: "Belegketten" }),
					/* @__PURE__ */ (0, U.jsxs)("span", { children: [
						u.fullChains || 0,
						" vollständig · ",
						u.pingsAnswered || 0,
						" beantwortet"
					] }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: "Delegation & Stufen" }),
					/* @__PURE__ */ (0, U.jsxs)("span", { children: [
						l.delegations || 0,
						" Delegationen · ",
						l.missionStages || 0,
						" Mission-Stufen"
					] }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: "Schwellen" }),
					/* @__PURE__ */ (0, U.jsxs)("span", { children: [
						(c.thresholds || [
							0,
							40,
							140,
							320
						]).join(" / "),
						" ",
						c.basis === "history_median_calibrated" ? "aus dem Verlauf" : c.basis === "calibrated_baseline" ? "aus der Basis" : "Standard"
					] })
				]
			}),
			/* @__PURE__ */ (0, U.jsx)("div", {
				className: "xp-bar",
				title: `${f}% im aktuellen Rang`,
				children: /* @__PURE__ */ (0, U.jsx)("i", { style: { width: `${f}%` } })
			}),
			/* @__PURE__ */ (0, U.jsx)("h2", { children: "Fehlermuster & Bias" }),
			Array.isArray(o.biases) && o.biases.length ? /* @__PURE__ */ (0, U.jsx)("div", {
				className: "bias-list",
				children: o.biases.map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "bias-card" + (e.streak > 0 ? " is-hot" : ""),
					children: [
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "bias-card-head",
							children: [/* @__PURE__ */ (0, U.jsx)("b", { children: e.patternLabel }), /* @__PURE__ */ (0, U.jsxs)("span", {
								className: "bias-score",
								children: [
									"Bias ",
									Number(e.biasScore || 0).toFixed(1),
									" · ",
									e.streak > 0 ? `Serie ×${e.streak}` : "Gemeistert"
								]
							})]
						}),
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "meta",
							children: [
								e.failCount || 0,
								"× Fehler (-",
								Math.abs(e.cumulativePenaltyXp || 0),
								" XP) · ",
								e.cleanAfterFail || 0,
								"× sauber gelöst (+",
								e.cumulativeBonusXp || 0,
								" Bonus-XP)"
							]
						}),
						e.lastDialogue ? /* @__PURE__ */ (0, U.jsx)("div", {
							className: "bias-directive",
							children: e.lastDialogue
						}) : null
					]
				}, e.patternKey))
			}) : /* @__PURE__ */ (0, U.jsx)("div", {
				className: "meta",
				style: { marginBottom: "12px" },
				children: "Keine aktiven Fehlermuster-Biases verzeichnet."
			}),
			/* @__PURE__ */ (0, U.jsx)("h2", { children: "Meilensteine" }),
			o.milestones?.length ? /* @__PURE__ */ (0, U.jsx)("div", {
				className: "milestone-list",
				children: o.milestones.map((e) => /* @__PURE__ */ (0, U.jsx)("span", {
					className: "milestone-pill",
					children: e.label
				}, e.id || e.label))
			}) : /* @__PURE__ */ (0, U.jsx)("div", {
				className: "meta",
				style: { marginBottom: "12px" },
				children: "Noch keine Meilensteine abgeschlossen."
			}),
			/* @__PURE__ */ (0, U.jsx)("h2", { children: "Warum hat dieser Agent XP erhalten?" }),
			/* @__PURE__ */ (0, U.jsx)("div", {
				className: "meta",
				style: { marginBottom: "6px" },
				children: "Bewertet werden nur Modellergebnisse & Arbeitsweise (+XP / Bonus-XP; -XP bei Nacharbeit/Wiederholungsfehlern). Daemon-Abbrüche & RPM-Limits bleiben 0 XP neutral."
			}),
			d.length ? /* @__PURE__ */ (0, U.jsx)("div", {
				className: "hist",
				children: d.map((e, t) => {
					let n = Number(e.xpDelta || 0);
					return /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "hist-row prog-row",
						children: [
							/* @__PURE__ */ (0, U.jsx)("b", {
								title: e.sourceKey || "",
								children: e.reason
							}),
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: n > 0 ? "xp-pos" : n < 0 ? "xp-neg" : "xp-zero",
								children: n > 0 ? `+${n} XP` : n < 0 ? `${n} XP` : "0 XP · Historie"
							}),
							/* @__PURE__ */ (0, U.jsx)("span", { children: /* @__PURE__ */ (0, U.jsx)("span", {
								title: e.refId ? String(e.refId) : "",
								children: e.eventId ? "Ereignis" : "Buchung"
							}) }),
							/* @__PURE__ */ (0, U.jsx)("span", { children: Re(e.createdAt) })
						]
					}, e.sourceKey || e.id || t);
				})
			}) : /* @__PURE__ */ (0, U.jsx)("div", {
				className: "meta",
				children: "Noch keine terminalen Ereignisse verbucht."
			})
		] }) : /* @__PURE__ */ (0, U.jsx)("div", {
			className: "meta",
			style: { marginBottom: "12px" },
			children: "Noch keine Progressionsdaten erfasst."
		}),
		/* @__PURE__ */ (0, U.jsx)("h2", { children: "Übergaben" }),
		/* @__PURE__ */ (0, U.jsxs)("div", {
			className: "meta",
			style: { marginBottom: "4px" },
			children: [
				V("main"),
				" übergibt an ",
				V(r.role),
				" · letzte Aufträge"
			]
		}),
		/* @__PURE__ */ (0, U.jsx)("div", {
			className: "hist",
			children: t.filter((e) => e.agentId === r.id).slice(0, 6).map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "hist-row",
				children: [
					/* @__PURE__ */ (0, U.jsx)("b", {
						title: e.task || "",
						children: (e.task || "").slice(0, 22) || "—"
					}),
					/* @__PURE__ */ (0, U.jsx)("span", { children: On(e) }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: e.finishedAt ? Re(e.finishedAt) : "offen" })
				]
			}, e.id))
		}),
		/* @__PURE__ */ (0, U.jsx)("h2", { children: "Frühere Führungen" }),
		/* @__PURE__ */ (0, U.jsx)("div", {
			className: "hist",
			children: i.map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "hist-row",
				children: [
					/* @__PURE__ */ (0, U.jsx)("b", { children: V(e.owner) }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: Re(e.createdAt) }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: e.retiredAt ? `bis ${Re(e.retiredAt)}` : "heute" }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: Number(e.jobs) === 1 ? "1 Auftrag" : `${e.jobs || 0} Aufträge` })
				]
			}, e.id))
		})
	] });
}
// factory/web/drawers/ThreadDossier.jsx
function la({ store: e, thread: t }) {
	let [n, r] = (0, _.useState)(""), [i, a] = (0, _.useState)(!1), o = async () => {
		let i = n.trim();
		if (i) try {
			await e.replyThread(t.id, i), r("");
		} catch (t) {
			e.showToast("Fehler: " + t.message);
		}
	}, s = async () => {
		if (e?.closeThread && !i) {
			a(!0);
			try {
				await e.closeThread(t.id);
			} catch (t) {
				e.showToast("Fehler: " + t.message);
			} finally {
				a(!1);
			}
		}
	}, c = V(t.author) && V(t.author) !== t.author ? `${V(t.author)} (${t.author})` : t.author || "main", l = Object.entries(t.receipts || {});
	return /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
		/* @__PURE__ */ (0, U.jsxs)("div", {
			className: "dossier-thread-head",
			children: [
				/* @__PURE__ */ (0, U.jsx)(hn, {
					role: t.author,
					size: 36
				}),
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "dossier-thread-meta",
					children: [/* @__PURE__ */ (0, U.jsx)("h2", { children: t.title }), /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "meta",
						children: [
							c,
							" · ",
							Re(t.createdAt),
							" ·",
							" ",
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: `thread-tag ${t.status === "closed" ? "ergebnis" : "frage"}`,
								children: t.status === "closed" ? "ergebnis" : "offen"
							})
						]
					})]
				}),
				t.status !== "closed" && e?.closeThread ? /* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "ghost",
					disabled: i,
					onClick: s,
					children: i ? "schließt…" : "als Ergebnis schließen"
				}) : null
			]
		}),
		/* @__PURE__ */ (0, U.jsx)("div", {
			className: "dossier-thread-comments",
			children: (t.comments || []).length ? (t.comments || []).map((e, t) => /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "comment dossier-comment-card",
				children: [/* @__PURE__ */ (0, U.jsx)(hn, {
					role: e.author,
					size: 22
				}), /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "txt",
					children: [/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "dossier-comment-head",
						children: [/* @__PURE__ */ (0, U.jsx)("b", { children: V(e.author) || e.author }), e.createdAt ? /* @__PURE__ */ (0, U.jsx)("span", {
							className: "meta",
							children: Re(e.createdAt)
						}) : null]
					}), /* @__PURE__ */ (0, U.jsx)("div", { children: e.body })]
				})]
			}, e.id || t)) : /* @__PURE__ */ (0, U.jsx)("div", {
				className: "meta",
				children: "Noch keine Antworten in diesem Thread."
			})
		}),
		l.length ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("h2", {
			style: { marginTop: "14px" },
			children: "Zustellung & Belege"
		}), /* @__PURE__ */ (0, U.jsx)("div", {
			className: "hist",
			children: l.map(([e, t]) => /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "hist-row",
				children: [
					/* @__PURE__ */ (0, U.jsx)("b", { children: V(e) || e }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: t.fetchedAt ? "abgerufen" : "zugestellt" }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: t.seenAt ? "gelesen" : "—" }),
					/* @__PURE__ */ (0, U.jsx)("span", { children: t.answeredAt ? "geantwortet" : "—" })
				]
			}, e))
		})] }) : null,
		/* @__PURE__ */ (0, U.jsx)("h2", {
			style: { marginTop: "14px" },
			children: "Antwort als Leitstand"
		}),
		/* @__PURE__ */ (0, U.jsx)("textarea", {
			id: "reply",
			rows: 4,
			placeholder: "Antwort schreiben (Strg+Enter zum Senden)",
			style: { width: "100%" },
			value: n,
			onChange: (e) => r(e.target.value),
			onKeyDown: (e) => {
				(e.ctrlKey || e.metaKey) && e.key === "Enter" && (e.preventDefault(), o());
			}
		}),
		/* @__PURE__ */ (0, U.jsx)("div", {
			style: {
				marginTop: "8px",
				display: "flex",
				gap: "8px",
				alignItems: "center"
			},
			children: /* @__PURE__ */ (0, U.jsx)("button", {
				className: "primary",
				id: "reply-send",
				type: "button",
				onClick: o,
				children: "senden"
			})
		})
	] });
}
// factory/web/drawers/PerfDossier.jsx
function ua({ store: e, stageBridge: t }) {
	let n = H(e, (e) => e.perfSnap) || t?.getPerfSnap?.() || {}, r = t?.getLayerTelemetry?.() || {}, i = {
		...n,
		...r
	}, a = i.hw || {}, o = {
		full: "Voll (volle Effekte)",
		spar: "Spar (reduzierte Dichte)",
		not: "Not (minimal / Ereignisimpuls)",
		"reduced-motion": "Reduced-Motion (statisch)"
	}[i.tier] || i.tier || "full", s = i.webglActive ? `aktiv${i.gpuMs !== null && i.gpuMs !== void 0 ? ` · ${i.gpuMs} ms` : ""}` : `Fallback SVG/CSS${i.webglFallbackReason ? ` (${i.webglFallbackReason})` : ""}`, c = i.canvasActive ? `aktiv · ${i.canvasParticles || 0} Partikel` : "Fallback SVG-Kanten";
	return /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
		/* @__PURE__ */ (0, U.jsxs)("div", {
			className: "kv",
			children: [
				/* @__PURE__ */ (0, U.jsx)("span", { children: "Aktives Profil" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: o }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "Modus" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: i.mode || "auto" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "FPS" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: i.fps !== null && i.fps !== void 0 ? String(i.fps) : "wird gemessen / n/a" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "CPU / RAM" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: `${a.cores || "?"} Kerne · ${a.memoryGb ? `${a.memoryGb} GB` : "RAM n/a"}` }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "Long Tasks" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: `${i.longTasks || 0} (${i.longTaskMs || 0} ms)` }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "JS-Heap" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: i.heapUsedMb !== null && i.heapUsedMb !== void 0 ? `${i.heapUsedMb} MB` : "n/a" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "L1 WebGL" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: s }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "L2 Canvas" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: c }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "L3 SVG Diff" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: `${i.l3DomReused || 0} wiederverwendet · ${i.l3DomRecreated || 0} aktualisiert` }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "Reduced-Motion" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: a.reducedMotion ? "aktiv" : "aus" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "Sichtbarkeit" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: i.hidden ? "pausiert (Tab verborgen)" : "sichtbar" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: "Aktive Effekte" }),
				/* @__PURE__ */ (0, U.jsx)("span", { children: `${i.activeFx || 0} aktiv · ${i.droppedFx || 0} uebersprungen` })
			]
		}),
		/* @__PURE__ */ (0, U.jsx)("h2", { children: "Profilsteuerung" }),
		/* @__PURE__ */ (0, U.jsx)("div", {
			className: "cfgbox",
			children: /* @__PURE__ */ (0, U.jsx)("div", {
				className: "cfgrow",
				children: [
					"auto",
					"full",
					"spar",
					"not"
				].map((e) => /* @__PURE__ */ (0, U.jsx)("button", {
					className: (i.mode === e ? "primary" : "ghost") + " perf-mode",
					"data-mode": e,
					type: "button",
					onClick: () => t?.setPerfMode?.(e),
					children: e
				}, e))
			})
		})
	] });
}
// factory/web/drawers/JobTableDossier.jsx
function da({ store: e, status: t }) {
	let n = Array.isArray(t?.jobs) ? t.jobs : [], r = new Map(n.map((e) => [e.id, e])), i = nn(n), a = (e) => {
		if (e.error) return String(e.error);
		if (e.state === "waiting") {
			let t = e.parentId ? r.get(e.parentId) : null;
			return t ? `wartet auf Kind-Auftraege (${t.role})` : "wartet auf Kind-Auftraege";
		}
		return e.cancelRequested ? "Abbruch angefordert" : e.exit !== null && e.exit !== void 0 && Number(e.exit) !== 0 ? `Exit ${e.exit}` : "—";
	};
	return /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsxs)("div", {
		className: "kv",
		children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Phasen" }), /* @__PURE__ */ (0, U.jsx)("span", { children: `eingereiht ${i.queued} · läuft ${i.running} · wartet ${i.waiting} · prüfung ${i.verifying} · fertig ${i.terminal}` })]
	}), n.length ? /* @__PURE__ */ (0, U.jsx)("div", {
		className: "jobtable-wrap",
		children: /* @__PURE__ */ (0, U.jsxs)("table", {
			className: "jobtable",
			children: [/* @__PURE__ */ (0, U.jsx)("thead", { children: /* @__PURE__ */ (0, U.jsxs)("tr", { children: [
				/* @__PURE__ */ (0, U.jsx)("th", { children: "Wer" }),
				/* @__PURE__ */ (0, U.jsx)("th", { children: "Auftrag" }),
				/* @__PURE__ */ (0, U.jsx)("th", { children: "Stand" }),
				/* @__PURE__ */ (0, U.jsx)("th", { children: "Wartet auf" }),
				/* @__PURE__ */ (0, U.jsx)("th", { children: "Dauer" }),
				/* @__PURE__ */ (0, U.jsx)("th", { children: "Aufwand" })
			] }) }), /* @__PURE__ */ (0, U.jsx)("tbody", { children: n.map((t) => {
				let n = tn(t), i = t.parentId ? r.get(t.parentId) : null, o = t.parentId ? i ? V(i.role) : "anderer Auftrag" : "—", s = Number(t.tokens || 0), c = Number(t.completion || 0);
				return /* @__PURE__ */ (0, U.jsxs)("tr", {
					"data-job": t.id,
					style: { cursor: "pointer" },
					onClick: () => e.openJobDossier(t.id),
					children: [
						/* @__PURE__ */ (0, U.jsx)("td", { children: /* @__PURE__ */ (0, U.jsxs)("span", {
							className: "who",
							children: [/* @__PURE__ */ (0, U.jsx)(hn, {
								role: t.role,
								size: 18
							}), /* @__PURE__ */ (0, U.jsx)("span", { children: /* @__PURE__ */ (0, U.jsx)("b", { children: V(t.role) }) })]
						}) }),
						/* @__PURE__ */ (0, U.jsx)("td", {
							className: "meta",
							children: String(t.task || "").replace(/\s+/g, " ").trim().slice(0, 72) || "ohne Auftrag"
						}),
						/* @__PURE__ */ (0, U.jsx)("td", { children: /* @__PURE__ */ (0, U.jsx)("span", {
							className: `badge ${n.outcome}`,
							children: n.label
						}) }),
						/* @__PURE__ */ (0, U.jsx)("td", {
							className: "meta",
							children: o
						}),
						/* @__PURE__ */ (0, U.jsx)("td", {
							className: "meta",
							children: a(t)
						}),
						/* @__PURE__ */ (0, U.jsx)("td", {
							className: "meta",
							children: qe(t)
						}),
						/* @__PURE__ */ (0, U.jsxs)("td", {
							className: "meta",
							title: t.id,
							children: [
								Ve(s + c),
								" Zeichen gesendet, ",
								Ve(c),
								" zurück"
							]
						})
					]
				}, t.id);
			}) })]
		})
	}) : /* @__PURE__ */ (0, U.jsx)("div", {
		className: "meta",
		children: "Keine Vorgänge erfasst."
	})] });
}
// factory/web/DrawerHost.jsx
function fa({ store: e, stageBridge: t }) {
	let n = H(e, e.selectors.drawer), r = H(e, (e) => e.status?.jobs || []), i = H(e, (e) => e.status), a = (0, _.useRef)(null), o = (0, _.useRef)(null), s = (0, _.useRef)(null), c = (0, _.useRef)(null), l = (0, _.useRef)(!1);
	return (0, _.useEffect)(() => {
		if (n.open && n.kind === "config") {
			let e = new AbortController();
			return Zi(n.payload?.focusProvider || null, { signal: e.signal }), () => {
				e.abort(), o.current && (o.current.innerHTML = "");
			};
		}
	}, [
		n.open,
		n.kind,
		n.payload
	]), (0, _.useEffect)(() => {
		let e = l.current;
		if (!e && n.open) {
			let e = n.returnToId ? document.getElementById(n.returnToId) : null, t = document.activeElement, r = e || (t && t !== document.body && !a.current?.contains(t) ? t : null);
			c.current = r && typeof r.focus == "function" ? r : null, t && !a.current?.contains(t) && s.current?.focus?.();
		} else if (e && !n.open) {
			let e = c.current && document.contains(c.current) ? c.current : n.returnToId ? document.getElementById(n.returnToId) : null;
			c.current = null, e && typeof e.focus == "function" && e.focus();
		}
		l.current = n.open;
	}, [n.open, n.returnToId]), (0, _.useEffect)(() => {
		if (!n.open) return;
		let e = a.current;
		if (!e) return;
		let t = (t) => {
			if (t.key !== "Tab") return;
			let n = [...e.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex=\"-1\"])")].filter((e) => !e.disabled && e.offsetParent !== null);
			if (!n.length) {
				t.preventDefault();
				return;
			}
			let r = n[0], i = n[n.length - 1], a = document.activeElement;
			e.contains(a) ? t.shiftKey && a === r ? (t.preventDefault(), i.focus()) : !t.shiftKey && a === i && (t.preventDefault(), r.focus()) : (t.preventDefault(), r.focus());
		};
		return document.addEventListener("keydown", t), () => document.removeEventListener("keydown", t);
	}, [n.open]), /* @__PURE__ */ (0, U.jsxs)("aside", {
		ref: a,
		className: "drawer" + (n.open ? " open" : ""),
		id: "drawer",
		"data-kind": n.open && n.kind || void 0,
		"data-job-id": n.open && n.kind === "job" && n.payload?.id || void 0,
		role: n.open ? "dialog" : void 0,
		"aria-modal": n.open ? "true" : void 0,
		"aria-hidden": n.open ? "false" : "true",
		"aria-label": n.title || "Akte",
		children: [/* @__PURE__ */ (0, U.jsxs)("header", { children: [/* @__PURE__ */ (0, U.jsx)("h2", {
			id: "drawer-title",
			children: n.title || "Akte"
		}), /* @__PURE__ */ (0, U.jsx)("button", {
			ref: s,
			className: "ghost",
			id: "drawer-close",
			type: "button",
			onClick: () => {
				document.activeElement && a.current?.contains(document.activeElement) && document.activeElement.blur(), e.closeDrawer();
			},
			children: "esc"
		})] }), /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "body",
			id: "drawer-body",
			ref: o,
			children: [
				n.open && n.kind === "job" && n.payload ? /* @__PURE__ */ (0, U.jsx)(aa, {
					job: n.payload,
					store: e
				}) : null,
				n.open && n.kind === "agent" && n.payload ? /* @__PURE__ */ (0, U.jsx)(ca, {
					payload: n.payload,
					jobs: r,
					store: e
				}) : null,
				n.open && n.kind === "thread" && n.payload ? /* @__PURE__ */ (0, U.jsx)(la, {
					store: e,
					thread: n.payload
				}) : null,
				n.open && n.kind === "history" && Array.isArray(n.payload) ? n.payload.length ? /* @__PURE__ */ (0, U.jsx)("div", {
					className: "hist",
					children: n.payload.map((t) => /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "hist-row",
						"data-retired": t.id,
						role: "button",
						tabIndex: 0,
						style: { cursor: "pointer" },
						onClick: () => e.openAgentDossier(t.id),
						onKeyDown: (n) => {
							(n.key === "Enter" || n.key === " ") && (n.preventDefault(), e.openAgentDossier(t.id));
						},
						children: [
							/* @__PURE__ */ (0, U.jsx)("b", { children: t.role }),
							/* @__PURE__ */ (0, U.jsx)("span", { children: t.owner }),
							/* @__PURE__ */ (0, U.jsxs)("span", { children: [
								Re(t.createdAt),
								" – ",
								Re(t.retiredAt)
							] }),
							/* @__PURE__ */ (0, U.jsxs)("span", { children: [t.jobs || 0, " jobs"] })
						]
					}, t.id))
				}) : /* @__PURE__ */ (0, U.jsx)("div", {
					className: "meta",
					children: "Noch kein Agent im Ruhestand."
				}) : null,
				n.open && n.kind === "perf" ? /* @__PURE__ */ (0, U.jsx)(ua, {
					store: e,
					stageBridge: t
				}) : null,
				n.open && n.kind === "github" ? /* @__PURE__ */ (0, U.jsx)(Qi, { store: e }) : null,
				n.open && n.kind === "jobtable" ? /* @__PURE__ */ (0, U.jsx)(da, {
					store: e,
					status: i
				}) : null
			]
		})]
	});
}
Object.freeze({
	mode: "manual",
	tone: "sachlich",
	remote: "origin",
	base: "main",
	identityName: "",
	identityEmail: "",
	cleanupTmp: !0
});
function pa(e) {
	return {
		ready: "Freigabe wartet",
		awaiting_release: "Loops fertig · Push wartet",
		awaiting_pr: "Push erledigt · PR wartet",
		running: "Git laeuft",
		complete: "abgeschlossen",
		blocked: "blockiert",
		failed: "fehlgeschlagen"
	}[e] || e;
}
// factory/web/ReleaseModal.jsx
function ma({ store: e }) {
	let t = H(e, e.selectors.release), n = (0, _.useRef)(null), r = (0, _.useRef)(null), i = (0, _.useRef)(!1), [a, o] = (0, _.useState)(""), s = t.current;
	(0, _.useEffect)(() => {
		s && o(s.commitMessage || s.evidence || "");
	}, [
		s?.id,
		s?.commitMessage,
		s?.evidence
	]), (0, _.useEffect)(() => {
		let e = i.current;
		if (!e && t.open) {
			let e = t.returnToId ? document.getElementById(t.returnToId) : document.activeElement;
			r.current = e && e !== document.body && typeof e.focus == "function" ? e : null, t.returnToId && n.current?.focus?.();
		} else if (e && !t.open) {
			let e = r.current && document.contains(r.current) ? r.current : document.getElementById("release-open");
			r.current = null, e && typeof e.focus == "function" ? e.focus() : document.activeElement?.blur?.();
		}
		i.current = t.open;
	}, [t.open, t.returnToId]);
	let c = !!(s?.branch && s?.base && s.branch !== s.base), l = s ? [
		`${s.scopeType}:${s.scopeId}`,
		s.sessionId ? `session ${s.sessionId}` : "",
		s.mode === "autonomous" ? "autonom" : "manuell",
		s.branch ? `branch ${s.branch}` : "",
		s.remote ? `remote ${s.remote}` : "",
		`${s.jobCount} Schritte`,
		`${s.fileCount} Dateien`
	].filter(Boolean).join(" · ") : "—", u = async (n) => {
		if (t.busy || !s) return;
		if (n === "close") {
			e.closeReleaseModal();
			return;
		}
		if (n === "refresh") {
			await e.prepareRelease();
			return;
		}
		let r = (s.operations || []).some((e) => e.action === "push" && e.status === "ok"), i = n === "retry" ? s.prUrl ? ["merge"] : r ? ["pr"] : ["commit", "push"] : n === "push" ? ["commit", "push"] : n === "pr" ? s.state === "awaiting_pr" ? ["pr"] : [
			"commit",
			"push",
			"pr"
		] : s.state === "awaiting_pr" ? ["pr", "merge"] : [
			"commit",
			"push",
			"pr",
			"merge"
		];
		await e.approveRelease(i, a);
	};
	return /* @__PURE__ */ (0, U.jsx)("div", {
		className: "release-overlay" + (t.open ? " open" : ""),
		id: "release-modal",
		"aria-hidden": t.open ? "false" : "true",
		role: "dialog",
		"aria-modal": "true",
		"aria-labelledby": "release-title",
		onClick: (t) => {
			t.target.id === "release-modal" && e.closeReleaseModal();
		},
		children: /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "release-window",
			children: [/* @__PURE__ */ (0, U.jsxs)("header", { children: [/* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("span", {
				className: "label",
				children: "Release-Gate"
			}), /* @__PURE__ */ (0, U.jsx)("h2", {
				id: "release-title",
				children: s ? `Freigabe · ${pa(s.state)}` : "Freigabe"
			})] }), /* @__PURE__ */ (0, U.jsx)("button", {
				ref: n,
				className: "ghost",
				type: "button",
				id: "release-close",
				onClick: () => e.closeReleaseModal(),
				children: "später"
			})] }), /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "release-body",
				children: [
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "release-queue",
						id: "release-queue",
						children: t.queueError ? /* @__PURE__ */ (0, U.jsxs)("div", {
							className: "meta",
							children: [
								"Freigaben nicht lesbar — Stand unbekannt (",
								t.queueError,
								"). Neuer Versuch beim naechsten Poll."
							]
						}) : t.queue.map((t) => /* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							"data-release-id": t.id,
							className: s?.id === t.id ? "active" : void 0,
							onClick: () => e.openReleaseById(t.id, { returnToId: "release-open" }),
							children: `${t.scopeType || "?"} · ${pa(t.state)} · ${String(t.evidence || t.id).slice(0, 52)}`
						}, t.id))
					}),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "release-meta",
						id: "release-meta",
						children: l
					}),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "release-evidence",
						id: "release-evidence",
						children: s?.evidence || "Keine Destill-Evidenz."
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "release-controls",
						children: [/* @__PURE__ */ (0, U.jsxs)("label", {
							className: "label",
							children: ["Ton", /* @__PURE__ */ (0, U.jsxs)("select", {
								id: "release-tone",
								"aria-label": "Destill-Ton",
								value: s?.tone || "sachlich",
								onChange: (t) => e.setReleaseTone(t.target.value).catch((t) => e.showToast("Ton nicht gespeichert: " + t.message)),
								children: [
									/* @__PURE__ */ (0, U.jsx)("option", {
										value: "sachlich",
										children: "sachlich"
									}),
									/* @__PURE__ */ (0, U.jsx)("option", {
										value: "knapp",
										children: "knapp"
									}),
									/* @__PURE__ */ (0, U.jsx)("option", {
										value: "sarkastisch",
										children: "sarkastisch"
									})
								]
							})]
						}), /* @__PURE__ */ (0, U.jsxs)("label", {
							className: "label",
							children: ["Modus", /* @__PURE__ */ (0, U.jsxs)("select", {
								id: "release-mode",
								"aria-label": "Release-Modus",
								value: t.config?.mode ?? "",
								onChange: (t) => e.setReleaseMode(t.target.value).catch((t) => e.showToast("Modus nicht gespeichert: " + t.message)),
								children: [
									t.config?.mode === "" ? /* @__PURE__ */ (0, U.jsx)("option", {
										value: "",
										children: "Modus unbekannt (nicht lesbar)"
									}) : null,
									/* @__PURE__ */ (0, U.jsx)("option", {
										value: "manual",
										children: "manuell"
									}),
									/* @__PURE__ */ (0, U.jsx)("option", {
										value: "autonomous",
										children: "autonom (Push, PR bleibt Pflicht)"
									})
								]
							})]
						})]
					}),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "release-diffstat",
						id: "release-diffstat",
						children: s ? `${s.diffStat || "Keine Diffstatistik"}${s.diffTruncated ? " · Diff gekuerzt: Commit blockiert, bitte Aenderungen aufteilen" : ""}${s.error ? ` · ${s.error}` : ""}` : "—"
					}),
					/* @__PURE__ */ (0, U.jsx)("pre", {
						className: "release-diff",
						id: "release-diff",
						children: s ? s.diff || "(kein Diff — Arbeitsbaum sauber oder bereits gepusht)" : "Diff wird geladen…"
					}),
					/* @__PURE__ */ (0, U.jsx)("label", {
						className: "release-commit-label",
						htmlFor: "release-commit",
						children: "Commit-Nachricht (nur bei ungepushtem Arbeitsstand)"
					}),
					/* @__PURE__ */ (0, U.jsx)("input", {
						id: "release-commit",
						maxLength: 180,
						placeholder: "Eine Zeile; der Body wird aus Evidenz und Diff erzeugt",
						value: a,
						onChange: (e) => o(e.target.value)
					}),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "release-status" + (t.statusBad ? " bad" : ""),
						id: "release-status",
						role: "status",
						children: t.status
					}),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "release-actions",
						id: "release-actions",
						children: s?.state === "ready" ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
							/* @__PURE__ */ (0, U.jsx)("button", {
								className: "primary",
								type: "button",
								disabled: t.busy,
								"data-rel-action": "push",
								onClick: () => u("push"),
								children: "Push"
							}),
							/* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								disabled: t.busy || !c,
								title: c ? void 0 : `Arbeitsbranch fehlt: PR braucht einen Branch ungleich ${s.base || "main"}`,
								"data-rel-action": "pr",
								onClick: () => u("pr"),
								children: "Push + PR"
							}),
							/* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								disabled: t.busy || !c,
								"data-rel-action": "merge",
								onClick: () => u("merge"),
								children: "Push + PR + Merge"
							})
						] }) : s?.state === "awaiting_pr" ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("button", {
							className: "primary",
							type: "button",
							disabled: t.busy,
							"data-rel-action": "pr",
							onClick: () => u("pr"),
							children: "PR erstellen · abschließen"
						}), /* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							disabled: t.busy,
							"data-rel-action": "merge",
							onClick: () => u("merge"),
							children: "PR + Merge"
						})] }) : s?.state === "blocked" || s?.state === "failed" ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
							/* @__PURE__ */ (0, U.jsx)("button", {
								className: "primary",
								type: "button",
								disabled: t.busy,
								"data-rel-action": "refresh",
								onClick: () => u("refresh"),
								children: "Stand neu einlesen"
							}),
							/* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								disabled: t.busy,
								"data-rel-action": "retry",
								onClick: () => u("retry"),
								children: "Erneut versuchen"
							}),
							/* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								"data-rel-action": "close",
								onClick: () => u("close"),
								children: "schließen"
							})
						] }) : /* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							"data-rel-action": "close",
							onClick: () => u("close"),
							children: "schließen"
						})
					})
				]
			})]
		})
	});
}
// factory/ui/l4-selectors.js
function ha(e) {
	if (!e) return "Bühne";
	try {
		return vt(e)?.name || e;
	} catch {
		return e;
	}
}
function ga(e) {
	let t = 0, n = String(e || "");
	for (let e = 0; e < n.length; e += 1) t = (t << 5) - t + n.charCodeAt(e) | 0;
	return Math.abs(t).toString(36);
}
function _a(e, t = 110) {
	let n = String(e || "").replace(/\s+/g, " ").trim();
	return n.length > t ? n.slice(0, t - 1).trimEnd() + "…" : n;
}
var va = 18e4, ya = 2e3, ba = 4e3, xa = 12e3;
function Sa(e) {
	let t = ya + 60 * Array.from(String(e ?? "")).length;
	return Math.min(xa, Math.max(ba, t));
}
function Ca(e) {
	let t = 0x811c9dc5;
	for (let n of String(e ?? "")) t ^= n.codePointAt(0), t = Math.imul(t, 16777619) >>> 0;
	return t;
}
function wa(e) {
	return e ? String(e.key || e.identityKey || e.id || e.name || e.role || "") : "";
}
function Ta(e) {
	let t = wa(e) || "buehne", n = Ca(t) % 360;
	return Object.freeze({
		key: t,
		hue: n,
		accent: `hsl(${n} 68% 62%)`,
		strip: `hsl(${n} 55% 26%)`,
		paper: `hsl(${n} 40% 93%)`,
		ink: `hsl(${n} 45% 14%)`
	});
}
var Ea = /* @__PURE__ */ new Set([
	"board.comment",
	"board.post",
	"board.answered",
	"job.delegated"
]);
function Da(e) {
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
		let r = Fr(n.trim(), "");
		if (r) return r;
	}
	return "";
}
function Oa(e, t, n) {
	let r = [...Array.isArray(e?.team) ? e.team : [], ...Array.isArray(e?.identities) ? e.identities : []], i = String(t || "").toLowerCase(), a = String(n || "").toLowerCase();
	return r.find((e) => i && String(e?.role || "").toLowerCase() === i) || r.find((e) => a && String(e?.name || "").toLowerCase() === a) || null;
}
function ka(e) {
	return String(e.role || e.name || "");
}
function Aa(e, t) {
	for (let n = 1; n <= e.length; n += 1) {
		let r = e[(t + n) % e.length];
		if (ka(r) && ka(r) !== ka(e[t])) return r;
	}
	return null;
}
function ja(e) {
	let t = [], n = Array.isArray(e?.threads) ? e.threads : [];
	for (let e of n) (Array.isArray(e?.comments) ? e.comments : []).forEach((n, r) => {
		let i = Da(n);
		if (!i) return;
		let a = Date.parse(n?.at || n?.createdAt || e?.updatedAt || "");
		t.push({
			key: "board:" + (e?.id || "") + ":" + (n?.id || r) + ":" + ga(i),
			role: String(n?.author || n?.role || ""),
			to: String(e?.role || ""),
			text: i,
			at: Number.isFinite(a) ? a : null
		});
	});
	return t;
}
function Ma(e) {
	let t = [];
	for (let n of e || []) {
		let e = String(n?.type || "");
		if (!Ea.has(e)) continue;
		let r = n?.data || n?.payload || n || {}, i = Da(r);
		if (!i) continue;
		let a = Date.parse(n?.t || r?.at || "");
		t.push({
			key: "event:" + (n?.id ?? ga(e + "|" + i)),
			role: String(r?.role || r?.author || n?.role || ""),
			to: String(r?.to || ""),
			text: i,
			at: Number.isFinite(a) ? a : null
		});
	}
	return t;
}
function Na(e) {
	let t = [];
	for (let n of e?.team || []) {
		let e = Da({
			status: n?.latest?.status,
			stage: n?.latest?.stage || n?.stage
		});
		e && t.push({
			key: "guild:" + (n.id || n.key || "") + ":" + ga(e),
			role: String(n.role || ""),
			to: "",
			text: e,
			at: null
		});
	}
	return t;
}
function Pa(e) {
	let t = [];
	for (let n of e || []) {
		let e = Da({ stage: n?.latest?.stage || n?.stageText || n?.stage });
		e && t.push({
			key: "fallback:" + (n.id || n.role || "") + ":" + ga(e),
			role: String(n.role || ""),
			to: "",
			text: e,
			at: null
		});
	}
	return t;
}
function Fa(e, t, n, r) {
	let i = String(e.role || ""), a = vt(i), o = Oa(r, i, e.name), s = Aa(t, n), c = s ? Oa(r, s.role, s.name) : null, l = s?.role || (e.to && e.to !== i ? e.to : ""), u = l ? Oa(r, l)?.name || vt(l).name || l : "", d = o?.name || a.name || e.name || "Bühne";
	return {
		id: "line:" + ga(i + "|" + e.text),
		at: e.at,
		role: i,
		speaker: d,
		castName: a.name || d,
		castAccent: a.accent || "",
		identityKey: wa(o) || i || d,
		roleLabel: o?.roleLabel || "",
		level: Number(o?.level) || 0,
		model: o?.model || "",
		provider: o?.provider || "",
		color: Ta(o || { role: i || d }),
		text: e.text,
		toRole: l,
		toName: u,
		repliesTo: c?.name || "",
		durationMs: Sa(e.text)
	};
}
function Ia({ board: e = null, recentEvents: t = [], guild: n = null, fallback: r = [], idleDialog: i = null, now: a = Date.now() } = {}) {
	let o = ja(e);
	o.push(...Ma(t)), o.length || o.push(...Na(n)), o.length || o.push(...Pa(r)), !o.length && i?.text && o.push({
		key: "idle:" + (i.key || ga(i.text)),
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
		t.forEach((e, r) => {
			let i = Fa(e, t, r, n);
			u.some((e) => e.id === i.id) || u.push(i);
		});
	}
	return u;
}
function La(e, t = []) {
	let n = [], r = Array.isArray(e?.threads) ? e.threads : [];
	for (let e of r) {
		let t = Array.isArray(e?.comments) ? e.comments : [], r = t.at(-1), i = r?.body || r?.text || r?.content || "";
		if (!i) continue;
		let a = r?.author || r?.role || "", o = e?.role && e.role !== a ? e.role : "Bühne";
		n.push({
			key: "board:" + (e.id || "") + ":" + t.length + ":" + ga(i),
			from: ha(a),
			to: ha(o),
			text: _a(i),
			kind: "note"
		});
	}
	for (let e of t || []) String(e?.type || "") === "job.delegated" && n.push({
		key: "delegated:" + (e.id || ga(e.role + (e.task || ""))),
		from: "Orchestrator",
		to: ha(e.role),
		text: _a(Fr(e.task || e.summary || "", "Ein neuer Auftrag liegt bereit."), 90),
		kind: "order"
	});
	return n;
}
function Ra(e, t) {
	let n = new Map(e || []), r = t?.roles && typeof t.roles == "object" ? t.roles : {}, i = [];
	for (let [e, t] of Object.entries(r)) {
		let r = Number(t?.level || 0);
		if (!r) continue;
		let a = n.get(e);
		a !== void 0 && r > a && i.push({
			role: e,
			level: r
		}), n.set(e, r);
	}
	return {
		levels: n,
		raised: i
	};
}
// factory/web/LevelPopup.jsx
var za = 4600;
function Ba({ store: e }) {
	let t = H(e, (e) => e.progression), n = (0, _.useRef)(/* @__PURE__ */ new Map()), r = (0, _.useRef)(/* @__PURE__ */ new Set()), [i, a] = (0, _.useState)([]);
	return (0, _.useEffect)(() => {
		let { levels: e, raised: i } = Ra(n.current, t);
		if (n.current = e, !i.length) return;
		let o = i.map((e) => ({
			...e,
			id: e.role + ":" + e.level + ":" + Date.now()
		}));
		a((e) => [...e, ...o].slice(-5));
		for (let e of o) {
			let t = setTimeout(() => {
				r.current.delete(t), a((t) => t.filter((t) => t.id !== e.id));
			}, za);
			r.current.add(t);
		}
	}, [t]), (0, _.useEffect)(() => () => {
		for (let e of r.current) clearTimeout(e);
		r.current.clear();
	}, []), /* @__PURE__ */ (0, U.jsx)("div", {
		className: "l4-level-popups",
		"aria-live": "polite",
		children: i.map((e) => {
			let t = vt(e.role);
			return /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "l4-level-popup",
				children: [/* @__PURE__ */ (0, U.jsx)("span", {
					className: "l4-lp-glyph",
					"aria-hidden": "true",
					children: t?.glyph || "◆"
				}), /* @__PURE__ */ (0, U.jsxs)("span", {
					className: "l4-lp-copy",
					children: [/* @__PURE__ */ (0, U.jsx)("b", { children: t?.name || e.role }), /* @__PURE__ */ (0, U.jsxs)("span", { children: ["Level ", e.level] })]
				})]
			}, e.id);
		})
	});
}
// factory/web/JobReportPopup.jsx
function Va({ accent: e = "#dcff4a", layout: t = "notiz" }) {
	return /* @__PURE__ */ (0, U.jsxs)("svg", {
		className: "jr-illustration",
		viewBox: "0 0 360 150",
		role: "img",
		"aria-label": t === "revue" ? "Eine Werkstatt mit rotem Prüflicht und einem Riss im Boden" : t === "uhrwerk" ? "Ein Messblatt mit Uhrwerk, Lineatur und Messmarken" : "Die Werkstatt mit Schornsteinen, Funken und einer stillen Maschine",
		children: [
			/* @__PURE__ */ (0, U.jsxs)("defs", { children: [/* @__PURE__ */ (0, U.jsxs)("linearGradient", {
				id: "jr-sky",
				x1: "0",
				y1: "0",
				x2: "0",
				y2: "1",
				children: [/* @__PURE__ */ (0, U.jsx)("stop", {
					offset: "0",
					stopColor: t === "revue" ? "#56222a" : "#6e4428",
					stopOpacity: "0.65"
				}), /* @__PURE__ */ (0, U.jsx)("stop", {
					offset: "1",
					stopColor: "#160e09",
					stopOpacity: "0.05"
				})]
			}), /* @__PURE__ */ (0, U.jsxs)("linearGradient", {
				id: "jr-glow",
				x1: "0",
				y1: "1",
				x2: "0",
				y2: "0",
				children: [/* @__PURE__ */ (0, U.jsx)("stop", {
					offset: "0",
					stopColor: e,
					stopOpacity: "0.8"
				}), /* @__PURE__ */ (0, U.jsx)("stop", {
					offset: "1",
					stopColor: e,
					stopOpacity: "0"
				})]
			})] }),
			/* @__PURE__ */ (0, U.jsx)("rect", {
				width: "360",
				height: "150",
				fill: "url(#jr-sky)"
			}),
			/* @__PURE__ */ (0, U.jsx)("circle", {
				cx: "304",
				cy: "34",
				r: "18",
				fill: e,
				opacity: "0.13"
			}),
			/* @__PURE__ */ (0, U.jsx)("path", {
				d: "M0 122h360v28H0z",
				fill: "#120c08",
				opacity: "0.92"
			}),
			/* @__PURE__ */ (0, U.jsx)("path", {
				d: "M26 122V86h34v36M68 122V72h48v50M126 122V93h52v29M188 122V60h62v62M258 122V82h38v40M304 122V97h34v25",
				fill: "#25170f",
				stroke: "#4c3322",
				strokeWidth: "1.5"
			}),
			/* @__PURE__ */ (0, U.jsx)("path", {
				d: "M34 86V78h18v8M76 72V64h32v8M198 60V51h42v9M266 82V74h22v8",
				fill: "#5a3a24",
				opacity: "0.85"
			}),
			/* @__PURE__ */ (0, U.jsx)("path", {
				d: "M46 78c-8-15 8-17 3-28m13 28c9-14-4-20 3-31m229 40c-7-12 7-16 3-25",
				fill: "none",
				stroke: "#bdb09c",
				strokeWidth: "3",
				strokeLinecap: "round",
				opacity: "0.28"
			}),
			/* @__PURE__ */ (0, U.jsxs)("g", {
				fill: e,
				children: [
					/* @__PURE__ */ (0, U.jsx)("circle", {
						cx: "151",
						cy: "108",
						r: "2.2",
						opacity: "0.8"
					}),
					/* @__PURE__ */ (0, U.jsx)("circle", {
						cx: "167",
						cy: "118",
						r: "1.5",
						opacity: "0.6"
					}),
					/* @__PURE__ */ (0, U.jsx)("circle", {
						cx: "179",
						cy: "103",
						r: "1.8",
						opacity: "0.7"
					}),
					/* @__PURE__ */ (0, U.jsx)("circle", {
						cx: "143",
						cy: "121",
						r: "1.2",
						opacity: "0.5"
					})
				]
			}),
			/* @__PURE__ */ (0, U.jsxs)("g", {
				stroke: "#4c3322",
				strokeWidth: "1",
				children: [/* @__PURE__ */ (0, U.jsx)("path", {
					d: "M94 105h18v17H94zM129 105h18v17h-18zM285 105h18v17h-18z",
					fill: "#1a110b"
				}), /* @__PURE__ */ (0, U.jsx)("path", {
					d: "M98 105V97h10v8M133 105V97h10v8M289 105V97h10v8",
					fill: "#1a110b"
				})]
			}),
			t === "pruefblatt" ? /* @__PURE__ */ (0, U.jsxs)("g", {
				stroke: e,
				strokeWidth: "2",
				fill: "none",
				opacity: "0.55",
				children: [
					/* @__PURE__ */ (0, U.jsx)("circle", {
						cx: "52",
						cy: "38",
						r: "9"
					}),
					/* @__PURE__ */ (0, U.jsx)("path", { d: "M47 38l4 4 7-9" }),
					/* @__PURE__ */ (0, U.jsx)("circle", {
						cx: "90",
						cy: "38",
						r: "9"
					}),
					/* @__PURE__ */ (0, U.jsx)("path", { d: "M85 38l4 4 7-9" })
				]
			}) : null,
			t === "revue" ? /* @__PURE__ */ (0, U.jsx)("path", {
				d: "M176 122l18-38 9 12 13-20 15 46",
				stroke: "#ff6a78",
				strokeWidth: "2",
				fill: "none",
				opacity: "0.7"
			}) : null,
			/* @__PURE__ */ (0, U.jsx)("path", {
				d: "M0 123h360",
				stroke: e,
				strokeWidth: "1",
				opacity: "0.35"
			}),
			/* @__PURE__ */ (0, U.jsx)("rect", {
				x: "0",
				y: "123",
				width: "360",
				height: "2",
				fill: "url(#jr-glow)",
				opacity: "0.5"
			})
		]
	});
}
function Ha({ section: e }) {
	return /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "jr-section",
		children: [
			/* @__PURE__ */ (0, U.jsx)("h3", { children: e.title }),
			e.body ? /* @__PURE__ */ (0, U.jsx)("p", {
				className: e.id === "verlauf" ? "jr-digest" : void 0,
				children: e.body
			}) : null,
			null,
			Array.isArray(e.bullets) && e.bullets.length ? /* @__PURE__ */ (0, U.jsx)("ul", {
				className: "jr-bullets",
				children: e.bullets.map((e, t) => /* @__PURE__ */ (0, U.jsx)("li", { children: e }, e + t))
			}) : null
		]
	});
}
function Ua({ store: e }) {
	let t = H(e, e.selectors.report), [n, r] = (0, _.useState)(""), [i, a] = (0, _.useState)(!1), o = (0, _.useRef)(null), s = (0, _.useRef)(null), c = (0, _.useRef)(null), l = (0, _.useRef)(!1), u = (0, _.useRef)(""), d = t?.job || null, f = t?.settings || {}, p = (0, _.useMemo)(() => ({
		...f,
		note: n
	}), [f, n]), m = (0, _.useMemo)(() => d ? Yn(d, p) : null, [d, p]), h = !!m?.compression, g = Array.isArray(t?.queue) ? t.queue.length : 0;
	if ((0, _.useEffect)(() => {
		d?.id && r(String(f.note || ""));
	}, [d?.id, f.note]), (0, _.useEffect)(() => {
		t?.open && d?.id && s.current?.scrollTo?.({
			top: 0,
			behavior: "auto"
		});
	}, [t?.open, d?.id]), (0, _.useEffect)(() => {
		let e = l.current;
		if (!e && t?.open) {
			let e = t.returnToId ? document.getElementById(t.returnToId) : document.activeElement;
			c.current = e && e !== document.body && typeof e.focus == "function" ? e : null, !d && !t.loading && o.current?.focus?.();
		} else if (e && !t?.open) {
			let e = c.current && document.contains(c.current) ? c.current : null;
			c.current = null, e && e.focus?.();
		}
		l.current = !!t?.open;
	}, [
		t?.open,
		t?.loading,
		t?.returnToId,
		d
	]), (0, _.useEffect)(() => {
		if (!t?.open || !d?.id) return;
		let e = `${t.kind || "job"}:${t.id || d.id}:${t.settings?.sound ? "on" : "off"}`;
		u.current !== e && (u.current = e, t.settings?.sound && Zn(!0));
	}, [
		t?.open,
		t?.settings?.sound,
		d?.id
	]), (0, _.useEffect)(() => {
		if (!t?.open) return;
		let n = (t) => {
			t.key === "Escape" && (t.preventDefault(), e.closeJobReport());
		};
		return document.addEventListener("keydown", n), () => document.removeEventListener("keydown", n);
	}, [t?.open, e]), !t?.open) return null;
	let v = () => e.closeJobReport();
	return /* @__PURE__ */ (0, U.jsx)("div", {
		className: "jr-overlay is-open",
		id: "job-report",
		role: "presentation",
		onMouseDown: (e) => {
			e.target === e.currentTarget && v();
		},
		children: /* @__PURE__ */ (0, U.jsxs)("article", {
			className: `jr-window is-${m?.statusTone || "ok"} is-layout-${m?.layout || "notiz"}`,
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "jr-title",
			children: [/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "jr-alertbar",
				children: [
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "jr-beacon",
						"aria-hidden": "true"
					}),
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "jr-alert-label",
						children: h ? "Zwischenbericht" : "Werkbericht"
					}),
					m ? /* @__PURE__ */ (0, U.jsx)("span", {
						className: "jr-profile-tag",
						children: m.kicker
					}) : null,
					g ? /* @__PURE__ */ (0, U.jsxs)("span", {
						className: "jr-queue",
						children: [
							g,
							" ",
							g === 1 ? "weiterer wartet" : "weitere warten"
						]
					}) : null,
					/* @__PURE__ */ (0, U.jsx)("button", {
						ref: o,
						type: "button",
						className: "ghost jr-close",
						id: "job-report-close",
						onClick: v,
						children: "schließen"
					})
				]
			}), /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "jr-scroll",
				ref: s,
				children: [
					t.loading ? /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "jr-loading",
						role: "status",
						children: [
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: "jr-loading-orb",
								"aria-hidden": "true"
							}),
							/* @__PURE__ */ (0, U.jsx)("b", { children: "Der Bericht wird aus der Akte geholt …" }),
							/* @__PURE__ */ (0, U.jsx)("span", { children: "Contract, Ergebnis und Belege werden gelesen." })
						]
					}) : null,
					t.error ? /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "jr-error",
						role: "alert",
						children: [
							/* @__PURE__ */ (0, U.jsx)("b", { children: "Der Bericht ist nicht lesbar." }),
							/* @__PURE__ */ (0, U.jsx)("span", { children: t.error }),
							/* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								className: "ghost",
								onClick: () => {
									let n = t.id || d?.id;
									return n ? t.kind === "compression" ? e.openInterimReport?.(n) : e.openJobReport?.(n) : null;
								},
								children: "erneut versuchen"
							})
						]
					}) : null,
					m ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
						/* @__PURE__ */ (0, U.jsxs)("header", {
							className: "jr-hero",
							children: [
								/* @__PURE__ */ (0, U.jsx)(Va, {
									accent: m.accent,
									layout: m.layout
								}),
								/* @__PURE__ */ (0, U.jsxs)("div", {
									className: "jr-hero-copy",
									children: [
										/* @__PURE__ */ (0, U.jsxs)("span", {
											className: "jr-kicker",
											children: [
												m.kicker,
												" · ",
												m.stamp
											]
										}),
										/* @__PURE__ */ (0, U.jsx)("h2", {
											id: "jr-title",
											children: m.title
										}),
										/* @__PURE__ */ (0, U.jsxs)("p", { children: [
											m.name,
											" · ",
											m.roleTitle || m.aspect
										] }),
										/* @__PURE__ */ (0, U.jsxs)("div", {
											className: "jr-hero-foot",
											children: [/* @__PURE__ */ (0, U.jsx)("span", { children: m.statusLabel }), /* @__PURE__ */ (0, U.jsx)("span", { children: m.priority })]
										})
									]
								}),
								/* @__PURE__ */ (0, U.jsxs)("div", {
									className: "jr-avatar-frame",
									style: { "--jr-accent": m.accent },
									children: [/* @__PURE__ */ (0, U.jsx)(hn, {
										role: m.avatarRole || m.role,
										size: 76
									}), /* @__PURE__ */ (0, U.jsx)("span", {
										className: "jr-avatar-label",
										children: m.name
									})]
								})
							]
						}),
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "jr-speech",
							children: [/* @__PURE__ */ (0, U.jsx)("div", {
								className: "jr-speech-avatar",
								children: /* @__PURE__ */ (0, U.jsx)(hn, {
									role: m.avatarRole || m.role,
									size: 42
								})
							}), /* @__PURE__ */ (0, U.jsxs)("div", {
								className: "jr-bubble",
								children: [/* @__PURE__ */ (0, U.jsxs)("span", { children: [
									m.name,
									" · ",
									m.voice
								] }), /* @__PURE__ */ (0, U.jsxs)("p", { children: [
									"„",
									m.quote,
									"“"
								] })]
							})]
						}),
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "jr-controls",
							children: [
								/* @__PURE__ */ (0, U.jsxs)("div", {
									className: "jr-voice",
									children: [
										/* @__PURE__ */ (0, U.jsx)("span", { children: "Stimme" }),
										/* @__PURE__ */ (0, U.jsx)("b", { children: m.name }),
										/* @__PURE__ */ (0, U.jsxs)("small", { children: [m.voice, " · fest vom Agenten"] })
									]
								}),
								/* @__PURE__ */ (0, U.jsx)("span", {
									className: "jr-voice-note",
									children: "Eine Fassung vom Berichterstatter, ohne Auswahl."
								}),
								/* @__PURE__ */ (0, U.jsxs)("label", {
									className: "jr-sound",
									children: [/* @__PURE__ */ (0, U.jsx)("input", {
										type: "checkbox",
										checked: !!f.sound,
										onChange: (t) => e.setReportSettings({ sound: t.target.checked })
									}), /* @__PURE__ */ (0, U.jsx)("span", { children: "Klang" })]
								})
							]
						}),
						/* @__PURE__ */ (0, U.jsxs)("label", {
							className: "jr-note",
							children: [/* @__PURE__ */ (0, U.jsxs)("span", { children: ["Anmerkung aus dem Büro ", /* @__PURE__ */ (0, U.jsx)("em", { children: "optional" })] }), /* @__PURE__ */ (0, U.jsx)("textarea", {
								id: "job-report-note",
								maxLength: 320,
								rows: 2,
								value: n,
								placeholder: "Zum Beispiel: „Für das Team kurz erklären, was als Nächstes passiert.“",
								onChange: (e) => r(e.target.value),
								onBlur: () => e.setReportSettings({ note: n })
							})]
						}),
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "jr-role-profile",
							children: [
								/* @__PURE__ */ (0, U.jsx)("span", { children: "Rolle" }),
								/* @__PURE__ */ (0, U.jsx)("b", { children: m.roleTitle || m.aspect }),
								m.perspective && m.perspective !== (m.roleTitle || m.aspect) ? /* @__PURE__ */ (0, U.jsx)("small", { children: m.perspective }) : null
							]
						}),
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: `jr-sheet is-${m.layout}`,
							children: [
								/* @__PURE__ */ (0, U.jsxs)("div", {
									className: "jr-sheet-head",
									children: [/* @__PURE__ */ (0, U.jsxs)("span", { children: [
										m.paperLabel,
										" · ",
										m.name
									] }), /* @__PURE__ */ (0, U.jsx)("span", { children: h ? "Zwischenbericht" : "Werkbericht" })]
								}),
								m.lead ? /* @__PURE__ */ (0, U.jsx)("p", {
									className: "jr-lead",
									children: m.lead
								}) : null,
								/* @__PURE__ */ (0, U.jsx)("div", {
									className: "jr-sections",
									children: m.sections.map((e) => /* @__PURE__ */ (0, U.jsx)(Ha, { section: e }, e.id))
								}),
								/* @__PURE__ */ (0, U.jsxs)("div", {
									className: "jr-signature",
									children: [
										/* @__PURE__ */ (0, U.jsx)("span", { className: "jr-sign-line" }),
										/* @__PURE__ */ (0, U.jsx)("b", { children: m.name }),
										/* @__PURE__ */ (0, U.jsx)("span", { children: m.aspect }),
										/* @__PURE__ */ (0, U.jsx)("span", { children: "·" }),
										/* @__PURE__ */ (0, U.jsx)("span", { children: m.finishedAt ? new Date(m.finishedAt).toLocaleString("de-DE", {
											dateStyle: "short",
											timeStyle: "short"
										}) : "Zeit nicht erfasst" })
									]
								})
							]
						}),
						/* @__PURE__ */ (0, U.jsxs)("footer", {
							className: "jr-footer",
							children: [/* @__PURE__ */ (0, U.jsx)("span", {
								className: "jr-shelf-note",
								children: "Im Büro abgelegt · bleibt als Aushang sichtbar"
							}), /* @__PURE__ */ (0, U.jsxs)("div", {
								className: "jr-footer-actions",
								children: [/* @__PURE__ */ (0, U.jsx)("button", {
									type: "button",
									className: "ghost",
									onClick: async () => {
										if (m) try {
											await navigator.clipboard?.writeText?.(Xn(m)), a(!0), window.setTimeout(() => a(!1), 1800);
										} catch {
											e.showToast?.("Kopieren nicht erlaubt");
										}
									},
									children: i ? "kopiert" : "Text kopieren"
								}), /* @__PURE__ */ (0, U.jsx)("button", {
									type: "button",
									className: "primary",
									onClick: v,
									children: g ? "nächster Bericht" : h ? "weiter im Lauf" : "zurück ins Büro"
								})]
							})]
						})
					] }) : null
				]
			})]
		})
	});
}
// factory/web/GuildLevelPopup.jsx
var Wa = 4600;
function Ga({ store: e }) {
	let t = H(e, (e) => e.guild?.team || []), n = (0, _.useRef)(/* @__PURE__ */ new Map()), r = (0, _.useRef)(!1), i = (0, _.useRef)(/* @__PURE__ */ new Set()), [a, o] = (0, _.useState)([]);
	return (0, _.useEffect)(() => {
		if (!t.length) return;
		let e = [], a = /* @__PURE__ */ new Map();
		for (let i of t) {
			let t = Number(i.level) || 1;
			a.set(i.key, t);
			let o = n.current.get(i.key);
			r.current && o !== void 0 && t > o && e.push({
				...i,
				level: t
			});
		}
		if (n.current = a, !r.current) {
			r.current = !0;
			return;
		}
		if (!e.length) return;
		let s = e.map((e) => ({
			...e,
			popupId: `${e.id}:${e.level}:${Date.now()}`
		}));
		o((e) => [...e, ...s].slice(-5));
		for (let e of s) {
			let t = setTimeout(() => {
				i.current.delete(t), o((t) => t.filter((t) => t.popupId !== e.popupId));
			}, Wa);
			i.current.add(t);
		}
	}, [t]), (0, _.useEffect)(() => () => {
		for (let e of i.current) clearTimeout(e);
		i.current.clear();
	}, []), /* @__PURE__ */ (0, U.jsx)("div", {
		className: "l4-level-popups",
		"aria-live": "polite",
		children: a.map((e) => /* @__PURE__ */ (0, U.jsx)("div", {
			className: "l4-level-popup is-guild",
			children: /* @__PURE__ */ (0, U.jsxs)("span", {
				className: "l4-lp-copy",
				children: [/* @__PURE__ */ (0, U.jsx)("b", { children: e.name }), /* @__PURE__ */ (0, U.jsxs)("span", { children: [
					"Level ",
					e.level,
					" · ",
					e.roleLabel || e.role
				] })]
			})
		}, e.popupId))
	});
}
var Ka = Object.freeze({
	ok: "ok",
	warn: "warn",
	escalate: "eskaliert",
	fail: "fehlgeschlagen",
	unknown: ""
}), qa = Object.freeze({
	ok: "var(--mint)",
	warn: "var(--sky)",
	escalate: "var(--warn)",
	fail: "var(--bad)",
	unknown: "var(--dim)"
}), Ja = Object.freeze({
	unknown: 0,
	ok: 1,
	warn: 2,
	escalate: 3,
	fail: 4
});
function Ya(e) {
	if (!e) return "var(--dim)";
	if (e.cooldownMs > 0) return "var(--bad)";
	let t = Number(e.rpm || 0) / Math.max(1, Number(e.learnedLimit || 1));
	return t > .85 ? "var(--bad)" : t > .6 ? "var(--warn)" : Number(e.inflight || 0) > 0 ? "var(--signal)" : "var(--mint)";
}
function Xa(e) {
	let t = {
		regret: "n/a",
		rejects: "n/a",
		loss: "n/a",
		lossLevel: "unknown",
		lossLabel: "",
		lossColor: qa.unknown,
		worstLevel: "unknown"
	};
	if (!e) return t;
	let n = (e) => Number(e?.samples || 0) > 0 && e?.value !== null && e?.value !== void 0 && Number.isFinite(Number(e.value)), r = (e) => n(e) ? `${(Number(e.value) * 100).toFixed(1)}%` : "n/a", i = n(e.contextLossRate) ? bi("contextLossRate", Number(e.contextLossRate.value)) : "unknown", a = [
		e.routeRegret?.level,
		e.contractRejectRate?.level,
		i
	].reduce((e, t) => Ja[t] > Ja[e] ? t : e, "unknown");
	return {
		regret: r(e.routeRegret),
		rejects: r(e.contractRejectRate),
		loss: r(e.contextLossRate),
		lossLevel: i,
		lossLabel: Ka[i] || "",
		lossColor: qa[i] || qa.unknown,
		worstLevel: a
	};
}
function Za(e = {}, t = {}, n = [], { now: r = Date.now(), compact: i = !1 } = {}) {
	let a = e && typeof e == "object" ? e : {}, o = t && typeof t == "object" ? t : {}, s = Array.isArray(a.keys) ? a.keys : [], c = Array.isArray(a.providers) ? a.providers : [], l = a.strategy ? String(a.strategy) : "unknown", u = String(a.provider || o.provider?.id || c.find((e) => e.active)?.id || "default"), d = String(a.activeModel || o.modell || o.provider?.model || "—"), f = Xa(a.metrics || null), p = Array.isArray(o.jobs) ? o.jobs : [], m = p.find((e) => e.state === "running" || o.running && e.id === o.running) || null, h = p.find((e) => e.finishedAt && r - new Date(e.finishedAt).getTime() < 6e3) || null, g = o.missions?.current || null, _ = c.length ? c.slice(0, i ? 3 : 4) : [{
		id: u,
		name: o.provider?.name || u,
		free: !1,
		auth: "key",
		active: !0,
		defaultModel: d,
		keyCount: s.length,
		capacity: s.reduce((e, t) => e + Number(t.learnedLimit || 0), 0),
		models: d && d !== "—" ? [{
			id: d,
			weight: 1,
			free: !1,
			contextWindow: 128e3
		}] : []
	}], v = s.reduce((e, t) => e + Number(t.rpm || 0), 0), y = s.reduce((e, t) => e + Number(t.tpm || 0), 0), b = Math.max(1, s.reduce((e, t) => e + Number(t.learnedLimit || 0), 0)), x = Math.max(1, Number(a.rpmLimit || Math.round(b / Math.max(1, s.length)) || b)), S = Math.max(1, Number(a.expectedLimit || s.length * x || b)), C = String(a.endpoint || "—"), w = Math.max(0, Number(a.freeSlots || 0)), T = a.vision?.artDirector || null, E = s.reduce((e, t) => e + Number(t.inflight || 0), 0), D = s.filter((e) => Number(e.cooldownMs || 0) > 0).length, O = !!(m || h || E > 0), k = {
		id: "classifier",
		kind: "classifier",
		x: 112,
		y: 195,
		w: 176,
		h: 112,
		title: m ? Xt(m.role, 18) : g?.scope || "Wache am Tor",
		subtitle: m ? Xt(m.task || "Auftrag aktiv", 24) : g?.goal ? Xt(g.goal, 24) : "Lauscht auf nächste Queste",
		meta: m ? `${Math.max(1, Math.round((m.promptChars || 0) / 4))} Kraft · aktiv` : `${p.length} letzte Taten`,
		active: !!m,
		color: m ? "var(--signal)" : "var(--sky)"
	}, A = {
		id: "gate",
		kind: "gate",
		x: 332,
		y: 195,
		w: 184,
		h: 126,
		title: l === "pinned" ? "Pfad: Gebunden" : l === "spread" ? "Pfad: Verteilt" : "Policy-Gate",
		subtitle: `Reue ${f.regret} · Abwehr ${f.rejects}`,
		meta: `Verlust ${f.loss}${f.lossLabel ? ` · ${f.lossLabel}` : ""} · ${_.length} Hallen`,
		active: O,
		color: f.worstLevel === "fail" ? "var(--bad)" : f.worstLevel === "escalate" || f.worstLevel === "warn" ? "var(--warn)" : O ? "var(--signal)" : "var(--mint)"
	}, j = _.length <= 1 ? 0 : Math.min(96, 268 / Math.max(1, _.length - 1)), M = 195 - (_.length - 1) * j / 2, ee = _.map((e, t) => {
		let n = Array.isArray(e.models) ? e.models : [], r = n.slice(0, i ? 2 : 3), a = !!(e.active || e.id === u || m?.provider && m.provider === e.id), o = Math.round(M + t * j);
		return {
			id: `provider:${e.id}`,
			providerId: e.id,
			kind: "provider",
			x: 576,
			y: o,
			w: 214,
			h: Math.max(76, Math.min(104, 54 + r.length * 14)),
			title: Xt(e.name || e.id, 22),
			subtitle: Xt(e.defaultModel || d, 26),
			models: r,
			totalModels: n.length,
			free: !!e.free,
			capacity: Number(e.capacity || 0),
			keyCount: Number(e.keyCount || (a ? s.length : 0)),
			active: a,
			hot: a && O,
			color: a ? O ? "var(--signal)" : "var(--sky)" : "var(--dim)"
		};
	}), te = s.slice(0, i ? 4 : 6), N = te.length <= 1 ? 0 : Math.min(66, 292 / Math.max(1, te.length - 1)), P = 195 - (te.length - 1) * N / 2, F = te.map((e, t) => {
		let n = Number(e.rpm || 0) / Math.max(1, Number(e.learnedLimit || 1)), r = !!(e.inflight > 0 || m && m.key === e.key), i = Math.round(P + t * N);
		return {
			id: `key:${e.key}`,
			keyId: e.key,
			kind: "key",
			x: 848,
			y: i,
			w: 196,
			h: 54,
			title: Xt(e.key, 20),
			subtitle: `Atem ${e.rpm || 0}/${e.safeRpm ?? e.learnedLimit ?? 0} · ${e.phase || "unbekannt"}`,
			meta: e.cooldownMs > 0 ? `Ruhezeit ${Math.round(e.cooldownMs / 1e3)}s` : e.brakeRpm ? `Bremse ${e.brakeRpm} · Abstand ${e.margin} · ${Math.round(Number(e.confidence || 0) * 100)}%` : `Fluss ${e.tpm || 0} · rein ${e.ok || 0}/fehl ${e.err || 0}`,
			ratio: Math.max(0, Math.min(1, n)),
			inflight: Number(e.inflight || 0),
			cooldownMs: Number(e.cooldownMs || 0),
			latency: Number(e.latency || 0),
			rpm: Number(e.rpm || 0),
			learnedLimit: Number(e.learnedLimit || 0),
			phase: String(e.phase || "unknown"),
			brakeRpm: e.brakeRpm === null || e.brakeRpm === void 0 ? null : Number(e.brakeRpm),
			safeRpm: e.safeRpm === null || e.safeRpm === void 0 ? null : Number(e.safeRpm),
			confidence: Number(e.confidence || 0),
			safeRpm: e.safeRpm === null || e.safeRpm === void 0 ? Number(e.learnedLimit || 0) : Number(e.safeRpm),
			brakeRpm: e.brakeRpm === null || e.brakeRpm === void 0 ? null : Number(e.brakeRpm),
			margin: e.margin === null || e.margin === void 0 ? null : Number(e.margin),
			confidence: Number(e.confidence || 0),
			phase: String(e.phase || "unbekannt"),
			samples: Number(e.samples || 0),
			timeline: Array.isArray(e.timeline) ? e.timeline : [],
			hot: r,
			color: Ya(e)
		};
	}), ne = [];
	ne.push({
		id: "e-clf-gate",
		fromX: k.x + k.w / 2,
		fromY: k.y,
		toX: A.x - A.w / 2,
		toY: A.y,
		color: O ? "var(--signal)" : "var(--sky)",
		width: O ? 2.6 : 1.5,
		animated: O,
		opacity: O ? .92 : .45,
		label: m ? "entsandt" : "ruhig"
	});
	let re = ee.find((e) => e.active) || ee[0] || null;
	for (let e of ee) {
		let t = e.active && O;
		ne.push({
			id: `e-gate-${e.id}`,
			fromX: A.x + A.w / 2,
			fromY: A.y,
			toX: e.x - e.w / 2,
			toY: e.y,
			color: t ? "var(--signal)" : e.active ? "var(--sky)" : "var(--dim)",
			width: t ? 2.6 : e.active ? 1.8 : 1.1,
			animated: t,
			opacity: t ? .92 : e.active ? .65 : .24,
			label: e.active ? l === "pinned" ? "gebunden" : l === "spread" ? "leitpfad" : "aktiv" : "ersatz"
		});
	}
	if (re) for (let e of F) {
		let t = e.hot || O && e.cooldownMs === 0 && E === 0 && e === F[0];
		ne.push({
			id: `e-prov-${e.id}`,
			fromX: re.x + re.w / 2,
			fromY: re.y,
			toX: e.x - e.w / 2,
			toY: e.y,
			color: e.cooldownMs > 0 ? "var(--bad)" : t ? e.color : "var(--dim)",
			width: t ? 2.3 : 1.15,
			animated: t,
			opacity: e.cooldownMs > 0 ? .42 : t ? .9 : .3,
			label: e.inflight > 0 ? `${e.inflight} aktiv` : ""
		});
	}
	let ie = (Array.isArray(n) ? n : []).filter((e) => {
		let t = String(e?.type || "");
		return t.startsWith("routing.") || t.startsWith("llm.");
	}).slice(-12).reverse().map((e, t) => {
		let n = e.payload && typeof e.payload == "object" ? e.payload : e, r = [
			n.von && n.nach ? `${n.von}→${n.nach}` : n.provider || e.provider,
			n.modell || n.model || e.model,
			n.grund || n.reason || n.status || n.phase,
			n.latencyMs ? `${n.latencyMs}ms` : ""
		].filter(Boolean).join(" · ") || "Pfad-Impuls";
		return {
			id: e.id || `${e.t || ""}-${t}`,
			time: String(e.t || "").slice(11, 19) || "--:--:--",
			type: String(e.type || "routing"),
			msg: r,
			fresh: t === 0
		};
	});
	return {
		width: 980,
		height: 390,
		live: O,
		strategy: l,
		activeProviderId: u,
		activeModel: d,
		totalRpm: v,
		totalTpm: y,
		totalLimit: b,
		expectedLimit: S,
		rpmLimit: x,
		endpoint: C,
		freeSlots: w,
		artDirector: T,
		totalInflight: E,
		coolingCount: D,
		keysCount: s.length,
		keysShown: te.length,
		providersCount: _.length,
		metrics: f,
		classifierNode: k,
		gateNode: A,
		providerNodes: ee,
		keyNodes: F,
		edges: ne,
		events: ie
	};
}
function Qa(e) {
	return [
		e.classifierNode,
		e.gateNode,
		...e.providerNodes,
		...e.keyNodes
	];
}
var $a = Object.freeze([
	"morning",
	"midday",
	"dusk",
	"night",
	"storm",
	"deepnight"
]), eo = Object.freeze({
	morning: Object.freeze({
		label: "Morgen",
		filter: "none"
	}),
	midday: Object.freeze({
		label: "Mittag",
		filter: "none"
	}),
	dusk: Object.freeze({
		label: "Daemmerung",
		filter: "saturate(0.94) brightness(0.96)"
	}),
	night: Object.freeze({
		label: "Nacht",
		filter: "brightness(0.72) saturate(0.86)"
	}),
	storm: Object.freeze({
		label: "Sturm",
		filter: "grayscale(0.45) brightness(0.82)"
	}),
	deepnight: Object.freeze({
		label: "Nachtschicht",
		filter: "brightness(0.55) saturate(0.7)"
	})
}), to = new Set($a);
function no(e) {
	let t = String(e || "");
	return to.has(t) ? t : "morning";
}
function ro(e) {
	return `/ui/room-${no(e)}-stage.png`;
}
function io(e) {
	return `/ui/room-${no(e)}.png`;
}
function ao(e = /* @__PURE__ */ new Date(), t = []) {
	let n = e instanceof Date ? e.getTime() : Number(e) || Date.now();
	if ((t || []).some((e) => {
		if (!e || !e.finishedAt) return !1;
		let t = new Date(e.finishedAt).getTime();
		return Number.isFinite(t) ? n - t < 9e4 && e.exit !== void 0 && e.exit !== null && Number(e.exit) !== 0 : !1;
	})) return "storm";
	let r = new Date(n).getHours();
	return r < 5 ? "deepnight" : r < 10 ? "morning" : r < 16 ? "midday" : r < 20 ? "dusk" : "night";
}
function oo(e) {
	return `/ui/prop-${e}.png`;
}
var so = Object.freeze([
	Object.freeze({
		id: "frame-window",
		className: "is-pendant",
		height: "26%"
	}),
	Object.freeze({
		id: "frame-workshop",
		className: "is-fern",
		height: "26%"
	}),
	Object.freeze({
		id: "data-drive",
		className: "is-papers",
		height: "8%"
	}),
	Object.freeze({
		id: "badge",
		className: "is-mug",
		height: "5%"
	}),
	Object.freeze({
		id: "bench",
		className: "is-toolbox",
		height: "14%"
	})
]), co = Object.freeze([
	"shinon",
	"vannon",
	"lhytaria",
	"lillith"
]), lo = Object.freeze([
	"idle",
	"work",
	"walk",
	"talk",
	"review",
	"cheer",
	"waiting",
	"failed",
	"done"
]);
function uo(e, t = "idle") {
	return co.includes(String(e || "")) ? `/ui/state-${e}-${lo.includes(String(t)) ? String(t) : "idle"}-cut.png` : null;
}
var fo = Object.freeze([
	"shinon",
	"vannon",
	"lhytaria",
	"lillith"
]);
function po(e) {
	return fo.includes(String(e));
}
var mo = Object.freeze(["a", "b"]);
function ho(e, t) {
	return `guild-${fo.includes(String(e)) ? String(e) : fo[0]}-${t}.png`;
}
function go(e, t = "a") {
	return `/ui/${ho(e, mo.includes(String(t)) ? String(t) : "a")}?v=3`;
}
function _o(e) {
	return `/ui/${ho(e, "photo")}?v=3`;
}
// factory/web/router-graph-path.js
function vo(e, t, n, r) {
	let i = Math.max(24, (n - e) * .48);
	return `M ${e} ${t} C ${e + i} ${t}, ${n - i} ${r}, ${n} ${r}`;
}
// factory/web/SmartRouterGraph.jsx
function yo({ store: e, compact: t = !1, onOpenFull: n = null }) {
	let { routing: r, recentRoutingEvents: i, recentEvents: a, status: o, qualityTier: s, reducedMotion: c, focusKey: l } = H(e, e.selectors.routes, Je), [u, d] = (0, _.useState)("gate"), [f, p] = (0, _.useState)(null), m = (0, _.useMemo)(() => i?.length ? i : (a || []).filter((e) => {
		let t = String(e?.type || "");
		return t.startsWith("routing.") || t.startsWith("llm.");
	}), [i, a]), h = (0, _.useMemo)(() => Za(r || {}, o || {}, m, { compact: t }), [
		r,
		o,
		m,
		t
	]), g = !c && s !== "not", v = (0, _.useMemo)(() => Qa(h), [h]), y = v.find((e) => e.id === u) || h.gateNode, b = h.keyNodes.find((e) => e.id === f) || null, x = Array.isArray(o?.agents) ? o.agents : [], S = (Array.isArray(o?.jobs) ? o.jobs : []).find((e) => e.state === "running")?.role, C = (e, t) => wt(Te(x.find((t) => String(t.role) === String(e || ""))?.role || t)), w = C(S, "orchestrator"), T = C("main", "main"), E = (e) => wt(Te(x[e]?.role || [
		"orchestrator",
		"editor",
		"evil-twin",
		"main"
	][e % 4]));
	(0, _.useEffect)(() => {
		l && d("key:" + l);
	}, [l]);
	let D = () => /* @__PURE__ */ (0, U.jsx)("div", {
		className: "sr-svg-stage",
		children: /* @__PURE__ */ (0, U.jsxs)("svg", {
			className: "sr-svg",
			viewBox: "0 0 980 390",
			preserveAspectRatio: "xMidYMid meet",
			role: "img",
			"aria-label": "Smart Router Entscheidungs- und Key-Graph",
			children: [
				/* @__PURE__ */ (0, U.jsx)("defs", { children: /* @__PURE__ */ (0, U.jsxs)("filter", {
					id: "sr-glow",
					x: "-25%",
					y: "-25%",
					width: "150%",
					height: "150%",
					children: [/* @__PURE__ */ (0, U.jsx)("feGaussianBlur", {
						stdDeviation: "2.8",
						result: "blur"
					}), /* @__PURE__ */ (0, U.jsxs)("feMerge", { children: [/* @__PURE__ */ (0, U.jsx)("feMergeNode", { in: "blur" }), /* @__PURE__ */ (0, U.jsx)("feMergeNode", { in: "SourceGraphic" })] })]
				}) }),
				/* @__PURE__ */ (0, U.jsx)("g", {
					className: "sr-ground",
					"aria-hidden": "true",
					children: v.map((e) => /* @__PURE__ */ (0, U.jsx)("ellipse", {
						className: "sr-node-shadow",
						cx: e.x,
						cy: e.y + e.h / 2 + 6,
						rx: e.w * .42,
						ry: 9
					}, "shadow-" + e.id))
				}),
				/* @__PURE__ */ (0, U.jsx)("g", {
					className: "sr-edges",
					children: h.edges.map((e, t) => {
						let n = vo(e.fromX, e.fromY, e.toX, e.toY), r = "sr-edge" + (e.animated && g ? " is-flow" : g ? " is-idle" : "");
						return /* @__PURE__ */ (0, U.jsxs)("g", { children: [/* @__PURE__ */ (0, U.jsx)("path", {
							className: r,
							d: n,
							stroke: e.color,
							strokeWidth: e.width,
							strokeOpacity: e.opacity,
							filter: e.animated && s === "full" ? "url(#sr-glow)" : void 0
						}), g && (e.animated || t % 2 == 0) ? /* @__PURE__ */ (0, U.jsx)("circle", {
							className: "sr-packet",
							r: e.animated ? 3.5 : 2.1,
							fill: e.animated ? e.color : "#ffe391",
							opacity: e.animated ? .92 : .42,
							children: /* @__PURE__ */ (0, U.jsx)("animateMotion", {
								dur: e.animated ? "1.6s" : "5.4s",
								repeatCount: "indefinite",
								begin: `${(t * .35).toFixed(2)}s`,
								path: n
							})
						}) : null] }, e.id);
					})
				}),
				/* @__PURE__ */ (0, U.jsxs)("g", {
					className: `sr-node${y.id === h.classifierNode.id ? " is-selected" : ""}${h.classifierNode.active ? " is-live" : ""}`,
					onClick: () => d(h.classifierNode.id),
					children: [
						/* @__PURE__ */ (0, U.jsx)("rect", {
							x: h.classifierNode.x - h.classifierNode.w / 2,
							y: h.classifierNode.y - h.classifierNode.h / 2,
							width: h.classifierNode.w,
							height: h.classifierNode.h,
							rx: 13,
							fill: "rgba(26, 17, 11, 0.94)",
							stroke: h.classifierNode.color,
							strokeWidth: h.classifierNode.active ? 1.8 : 1.2
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-kicker",
							x: h.classifierNode.x,
							y: h.classifierNode.y - 34,
							textAnchor: "middle",
							children: "AUFTRAG / FOKUS"
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-title",
							x: h.classifierNode.x,
							y: h.classifierNode.y - 12,
							textAnchor: "middle",
							children: h.classifierNode.title
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-sub",
							x: h.classifierNode.x,
							y: h.classifierNode.y + 8,
							textAnchor: "middle",
							children: h.classifierNode.subtitle
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-sub",
							x: h.classifierNode.x,
							y: h.classifierNode.y + 28,
							textAnchor: "middle",
							fill: h.classifierNode.color,
							children: h.classifierNode.meta
						}),
						w ? /* @__PURE__ */ (0, U.jsx)("image", {
							className: "sr-actor",
							href: w,
							x: h.classifierNode.x - h.classifierNode.w / 2 - 4,
							y: h.classifierNode.y + h.classifierNode.h / 2 - 40,
							width: "36",
							height: "40",
							preserveAspectRatio: "xMidYMax meet",
							"aria-hidden": "true"
						}) : null,
						h.classifierNode.active ? /* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-quest-badge",
							x: h.classifierNode.x + h.classifierNode.w / 2 - 24,
							y: h.classifierNode.y - h.classifierNode.h / 2 - 7,
							textAnchor: "middle",
							children: "QUEST!"
						}) : /* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-idle-badge",
							x: h.classifierNode.x + h.classifierNode.w / 2 - 22,
							y: h.classifierNode.y - h.classifierNode.h / 2 - 7,
							textAnchor: "middle",
							children: "IDLE"
						})
					]
				}),
				/* @__PURE__ */ (0, U.jsxs)("g", {
					className: `sr-node sr-gate${y.id === h.gateNode.id ? " is-selected" : ""}${h.gateNode.active ? " is-live" : ""}`,
					onClick: () => d(h.gateNode.id),
					children: [
						/* @__PURE__ */ (0, U.jsx)("rect", {
							x: h.gateNode.x - h.gateNode.w / 2,
							y: h.gateNode.y - h.gateNode.h / 2,
							width: h.gateNode.w,
							height: h.gateNode.h,
							rx: 15,
							fill: "rgba(32, 21, 14, 0.96)",
							stroke: h.gateNode.color,
							strokeWidth: h.gateNode.active ? 2 : 1.3
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-kicker",
							x: h.gateNode.x,
							y: h.gateNode.y - 40,
							textAnchor: "middle",
							children: "PFAD-TOR"
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-title",
							x: h.gateNode.x,
							y: h.gateNode.y - 16,
							textAnchor: "middle",
							children: h.gateNode.title
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-sub",
							x: h.gateNode.x,
							y: h.gateNode.y + 8,
							textAnchor: "middle",
							children: h.gateNode.subtitle
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-sub",
							x: h.gateNode.x,
							y: h.gateNode.y + 28,
							textAnchor: "middle",
							fill: h.gateNode.color,
							children: h.gateNode.meta
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-sub",
							x: h.gateNode.x,
							y: h.gateNode.y + 46,
							textAnchor: "middle",
							children: h.live ? "● Pfad fließt" : "◌ Wache am Tor"
						}),
						T ? /* @__PURE__ */ (0, U.jsx)("image", {
							className: "sr-actor",
							href: T,
							x: h.gateNode.x - h.gateNode.w / 2 + 6,
							y: h.gateNode.y + h.gateNode.h / 2 - 38,
							width: "34",
							height: "38",
							preserveAspectRatio: "xMidYMax meet",
							"aria-hidden": "true"
						}) : null
					]
				}),
				h.providerNodes.map((e, t) => /* @__PURE__ */ (0, U.jsxs)("g", {
					className: `sr-node${y.id === e.id ? " is-selected" : ""}${e.hot ? " is-live" : ""}`,
					onClick: () => d(e.id),
					children: [
						/* @__PURE__ */ (0, U.jsx)("rect", {
							x: e.x - e.w / 2,
							y: e.y - e.h / 2,
							width: e.w,
							height: e.h,
							rx: 12,
							fill: e.active ? "rgba(30, 22, 15, 0.96)" : "rgba(20, 14, 10, 0.85)",
							stroke: e.color,
							strokeWidth: e.hot ? 1.9 : e.active ? 1.5 : 1
						}),
						/* @__PURE__ */ (0, U.jsxs)("text", {
							className: "sr-node-kicker",
							x: e.x - e.w / 2 + 12,
							y: e.y - e.h / 2 + 15,
							children: [
								e.active ? "STIMMEN-HALLE" : "ERSATZ-HALLE",
								" ",
								e.free ? "· FREI" : ""
							]
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-title",
							x: e.x - e.w / 2 + 12,
							y: e.y - e.h / 2 + 32,
							children: e.title
						}),
						e.models.map((t, n) => /* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-sub",
							x: e.x - e.w / 2 + 12,
							y: e.y - e.h / 2 + 49 + n * 14,
							children: `${String(t.id || "").split("/").pop().slice(0, 18)} · Gewicht ${t.weight ?? 1}${t.free ? " (frei)" : ""}`
						}, t.id || n)),
						E(t) ? /* @__PURE__ */ (0, U.jsx)("image", {
							className: "sr-actor",
							href: E(t),
							x: e.x + e.w / 2 - 40,
							y: e.y + e.h / 2 - 36,
							width: "34",
							height: "36",
							preserveAspectRatio: "xMidYMax meet",
							"aria-hidden": "true"
						}) : null
					]
				}, e.id)),
				h.keyNodes.length ? h.keyNodes.map((e) => {
					let t = e.w - 24, n = Math.round(t * e.ratio);
					return /* @__PURE__ */ (0, U.jsxs)("g", {
						className: `sr-node sr-key${e.hot ? " is-live" : ""}${y.id === e.id ? " is-selected" : ""}${f === e.id ? " is-hovered" : ""}`,
						onClick: () => d(e.id),
						onPointerEnter: () => p(e.id),
						onPointerLeave: () => p(null),
						onFocus: () => p(e.id),
						onBlur: () => p(null),
						tabIndex: 0,
						role: "button",
						"aria-label": `Schlüssel ${e.keyId}: ${e.rpm} von ${e.learnedLimit} Anfragen je Minute${e.brakeRpm === null ? "" : `, Bremse ${e.brakeRpm}`}, ${e.latency} Millisekunden`,
						children: [
							/* @__PURE__ */ (0, U.jsx)("rect", {
								x: e.x - e.w / 2,
								y: e.y - e.h / 2,
								width: e.w,
								height: e.h,
								rx: 10,
								fill: "rgba(22, 15, 10, 0.94)",
								stroke: e.color,
								strokeWidth: e.hot ? 1.8 : 1.15
							}),
							/* @__PURE__ */ (0, U.jsx)("image", {
								className: "sr-key-prop",
								href: oo("data-drive"),
								x: e.x - e.w / 2 + 7,
								y: e.y - 20,
								width: "17",
								height: "17",
								preserveAspectRatio: "xMidYMid meet",
								"aria-hidden": "true"
							}),
							/* @__PURE__ */ (0, U.jsx)("text", {
								className: "sr-node-title",
								x: e.x - e.w / 2 + 24,
								y: e.y - 7,
								children: e.title
							}),
							/* @__PURE__ */ (0, U.jsx)("text", {
								className: "sr-node-sub",
								x: e.x - e.w / 2 + 12,
								y: e.y + 8,
								children: e.subtitle
							}),
							/* @__PURE__ */ (0, U.jsx)("text", {
								className: "sr-mana-label",
								x: e.x - e.w / 2 + 12,
								y: e.y + 22,
								children: "MANA"
							}),
							/* @__PURE__ */ (0, U.jsx)("rect", {
								x: e.x - e.w / 2 + 12,
								y: e.y + 15,
								width: t,
								height: 4,
								rx: 2,
								fill: "rgba(246, 232, 210, 0.12)"
							}),
							/* @__PURE__ */ (0, U.jsx)("rect", {
								x: e.x - e.w / 2 + 12,
								y: e.y + 15,
								width: Math.max(2, n),
								height: 4,
								rx: 2,
								fill: e.color
							})
						]
					}, e.id);
				}) : /* @__PURE__ */ (0, U.jsxs)("g", {
					className: "sr-node",
					children: [
						/* @__PURE__ */ (0, U.jsx)("rect", {
							x: 750,
							y: 163,
							width: 196,
							height: 64,
							rx: 10,
							fill: "rgba(22, 15, 10, 0.9)",
							stroke: "var(--warn)",
							strokeDasharray: "4 4"
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-title",
							x: 848,
							y: 191,
							textAnchor: "middle",
							children: "Keine Schlüssel"
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-node-sub",
							x: 848,
							y: 209,
							textAnchor: "middle",
							children: "Kein Modell im Pool"
						})
					]
				}),
				b ? /* @__PURE__ */ (0, U.jsxs)("g", {
					className: "sr-key-preview",
					transform: `translate(${b.x - b.w / 2}, ${b.y + 36 > 298 ? b.y - 92 : b.y + 36})`,
					pointerEvents: "none",
					"aria-hidden": "true",
					children: [
						/* @__PURE__ */ (0, U.jsx)("rect", {
							width: b.w,
							height: "82",
							rx: "10",
							fill: "rgba(18, 12, 8, 0.98)",
							stroke: b.color,
							strokeWidth: "1.2"
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-key-preview-kicker",
							x: "12",
							y: "17",
							children: "SCHLÜSSEL · LIVE"
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-key-preview-title",
							x: "12",
							y: "35",
							children: b.keyId
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-key-preview-sub",
							x: "12",
							y: "51",
							children: `${b.rpm}/${b.learnedLimit} Anfragen · ${b.latency} ms`
						}),
						/* @__PURE__ */ (0, U.jsx)("text", {
							className: "sr-key-preview-sub",
							x: "12",
							y: "66",
							children: b.cooldownMs ? `Ruhezeit ${Math.round(b.cooldownMs / 1e3)} s` : b.brakeRpm === null ? `Fluss · ${b.inflight} im Flug · Bremse unbekannt` : `Bremse ${b.brakeRpm} · sicher ${b.safeRpm}`
						})
					]
				}) : null
			]
		})
	});
	return t ? /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "sr-compact-wrap",
		id: "smart-router-preview",
		"aria-label": "Routing-Vorschau",
		children: [/* @__PURE__ */ (0, U.jsxs)("div", {
			className: "sr-head-bar",
			children: [/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "sr-pill-strip",
				children: [
					/* @__PURE__ */ (0, U.jsxs)("span", {
						className: `sr-pill${h.live ? " is-live" : ""}`,
						title: "Live / erwartet aus Key-Anzahl x Provider-RPM",
						children: [
							/* @__PURE__ */ (0, U.jsx)("b", { children: h.strategy }),
							" · ",
							h.totalRpm,
							"/",
							h.expectedLimit,
							" Anfragen"
						]
					}),
					/* @__PURE__ */ (0, U.jsxs)("span", {
						className: "sr-pill",
						children: [
							h.keysCount,
							" Schlüssel · frei ",
							/* @__PURE__ */ (0, U.jsx)("b", { children: h.freeSlots })
						]
					}),
					/* @__PURE__ */ (0, U.jsxs)("span", {
						className: "sr-pill",
						children: ["Stimme ", /* @__PURE__ */ (0, U.jsx)("b", { children: String(h.activeModel || "—").split("/").pop().slice(0, 18) })]
					})
				]
			}), n ? /* @__PURE__ */ (0, U.jsx)("button", {
				type: "button",
				className: "ghost",
				onClick: n,
				id: "open-router-stage",
				children: "große ansicht"
			}) : null]
		}), D()]
	}) : /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "sr-wrap",
		id: "smart-router-graph",
		"aria-label": "Detailliertes Routing-Netzwerk",
		children: [
			/* @__PURE__ */ (0, U.jsx)("div", {
				className: "sr-head-bar",
				children: /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "sr-pill-strip",
					children: [
						/* @__PURE__ */ (0, U.jsxs)("span", {
							className: `sr-pill${h.live ? " is-live" : ""}`,
							children: ["Router ", /* @__PURE__ */ (0, U.jsx)("b", { children: h.live ? "Aktiv" : "Ruht" })]
						}),
						/* @__PURE__ */ (0, U.jsxs)("span", {
							className: "sr-pill",
							children: ["Strategie ", /* @__PURE__ */ (0, U.jsx)("b", { children: h.strategy })]
						}),
						/* @__PURE__ */ (0, U.jsxs)("span", {
							className: "sr-pill",
							children: ["Stimme ", /* @__PURE__ */ (0, U.jsx)("b", { children: h.activeModel })]
						}),
						/* @__PURE__ */ (0, U.jsxs)("span", {
							className: `sr-pill${h.coolingCount > 0 ? " is-warn" : ""}`,
							children: [
								"Schlüssel ",
								/* @__PURE__ */ (0, U.jsx)("b", { children: h.keysCount }),
								h.keysShown < h.keysCount ? ` (${h.keysShown} im Bild)` : "",
								" · unterwegs ",
								/* @__PURE__ */ (0, U.jsx)("b", { children: h.totalInflight }),
								" · ",
								h.totalRpm,
								"/",
								h.expectedLimit,
								" Anfragen"
							]
						}),
						/* @__PURE__ */ (0, U.jsxs)("span", {
							className: "sr-pill",
							title: "Freie Plaetze fuer gleichzeitige Auftraege",
							children: ["Frei ", /* @__PURE__ */ (0, U.jsx)("b", { children: h.freeSlots })]
						}),
						/* @__PURE__ */ (0, U.jsxs)("span", {
							className: "sr-pill",
							title: "Festes Vision-Modell fuer den Art-Director",
							children: ["Vision ", /* @__PURE__ */ (0, U.jsx)("b", { children: h.artDirector ? String(h.artDirector.model).split("/").pop().slice(0, 20) : "kein Pool-Modell" })]
						})
					]
				})
			}),
			D(),
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "sr-footer-grid",
				children: [/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "sr-event-strip",
					children: [/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "sr-box-head",
						children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Live-Signale" }), /* @__PURE__ */ (0, U.jsxs)("span", { children: [h.events.length, " Zeichen"] })]
					}), /* @__PURE__ */ (0, U.jsx)("div", {
						className: "sr-stream-list",
						children: h.events.length ? h.events.map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
							className: `sr-stream-row${e.fresh ? " is-fresh" : ""}`,
							children: [
								/* @__PURE__ */ (0, U.jsx)("span", { children: e.time }),
								/* @__PURE__ */ (0, U.jsx)("span", {
									className: "sr-ev-type",
									children: e.type
								}),
								/* @__PURE__ */ (0, U.jsx)("span", {
									className: "sr-ev-msg",
									title: e.msg,
									children: e.msg
								})
							]
						}, e.id)) : /* @__PURE__ */ (0, U.jsxs)("div", {
							className: "sr-stream-row",
							children: [
								/* @__PURE__ */ (0, U.jsx)("span", { children: "--:--:--" }),
								/* @__PURE__ */ (0, U.jsx)("span", {
									className: "sr-ev-type",
									children: "leer"
								}),
								/* @__PURE__ */ (0, U.jsx)("span", {
									className: "sr-ev-msg",
									children: "Router bereit — nächste Entscheidung erscheint live"
								})
							]
						})
					})]
				}), /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "sr-inspector",
					children: [
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "sr-box-head",
							children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Inspektor" }), /* @__PURE__ */ (0, U.jsx)("span", { children: y.title })]
						}),
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "sr-kv",
							children: [
								/* @__PURE__ */ (0, U.jsx)("span", { children: "Name" }),
								/* @__PURE__ */ (0, U.jsx)("span", { children: y.title }),
								/* @__PURE__ */ (0, U.jsx)("span", { children: "Stand" }),
								/* @__PURE__ */ (0, U.jsx)("span", { children: y.subtitle || "—" }),
								/* @__PURE__ */ (0, U.jsx)("span", { children: "Auslastung" }),
								/* @__PURE__ */ (0, U.jsx)("span", { children: y.meta || `${y.capacity || 0} Anfragen je Minute` }),
								y.kind === "key" ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
									/* @__PURE__ */ (0, U.jsx)("span", { children: "Key-Zustand" }),
									/* @__PURE__ */ (0, U.jsxs)("span", { children: [
										y.phase,
										" · ",
										y.safeRpm,
										" sicher · ",
										y.brakeRpm ?? "kein Bremspunkt"
									] }),
									/* @__PURE__ */ (0, U.jsx)("span", { children: "Abstand" }),
									/* @__PURE__ */ (0, U.jsxs)("span", { children: [
										y.margin ?? "—",
										" RPM · Konfidenz ",
										Math.round((y.confidence || 0) * 100),
										"% · ",
										y.samples,
										" Messungen"
									] })
								] }) : null,
								/* @__PURE__ */ (0, U.jsx)("span", { children: "Erwartet" }),
								/* @__PURE__ */ (0, U.jsxs)("span", { children: [
									h.expectedLimit,
									" Anfragen · ",
									h.keysCount,
									" Schlüssel × ",
									h.rpmLimit
								] }),
								/* @__PURE__ */ (0, U.jsx)("span", { children: "Bildstimme" }),
								/* @__PURE__ */ (0, U.jsx)("span", { children: h.artDirector ? `${h.artDirector.model} · ${h.artDirector.providerName || h.artDirector.provider}` : "kein Bildmodell im Pool" }),
								/* @__PURE__ */ (0, U.jsx)("span", { children: "Routing-Werte" }),
								/* @__PURE__ */ (0, U.jsxs)("span", { children: [
									"Umweg ",
									h.metrics.regret,
									" · Abwehr ",
									h.metrics.rejects
								] }),
								/* @__PURE__ */ (0, U.jsx)("span", { children: "Kontextverlust" }),
								/* @__PURE__ */ (0, U.jsxs)("span", {
									className: `sr-metric is-${h.metrics.lossLevel}`,
									style: { color: h.metrics.lossColor },
									children: [h.metrics.loss, h.metrics.lossLabel ? ` · ${h.metrics.lossLabel}` : ""]
								})
							]
						}),
						y.kind === "key" ? /* @__PURE__ */ (0, U.jsxs)("div", {
							className: "sr-key-timeline",
							"aria-label": "Key-Messhistorie",
							children: [/* @__PURE__ */ (0, U.jsxs)("div", {
								className: "sr-box-head",
								children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Key-Timeline" }), /* @__PURE__ */ (0, U.jsxs)("span", { children: [y.timeline.length, " Messungen"] })]
							}), y.timeline.length ? y.timeline.map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
								className: "sr-stream-row",
								children: [
									/* @__PURE__ */ (0, U.jsx)("span", { children: String(e.at || "").slice(11, 19) || "--:--:--" }),
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: "sr-ev-type",
										children: e.kind
									}),
									/* @__PURE__ */ (0, U.jsxs)("span", {
										className: "sr-ev-msg",
										children: [
											e.rpm,
											" RPM",
											e.brakeRpm === null ? "" : ` · Bremse ${e.brakeRpm}`,
											e.safeRpm === null ? "" : ` · sicher ${e.safeRpm}`,
											e.status ? ` · HTTP ${e.status}` : ""
										]
									})
								]
							}, e.id)) : /* @__PURE__ */ (0, U.jsxs)("div", {
								className: "sr-stream-row",
								children: [
									/* @__PURE__ */ (0, U.jsx)("span", { children: "--:--:--" }),
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: "sr-ev-type",
										children: "leer"
									}),
									/* @__PURE__ */ (0, U.jsx)("span", {
										className: "sr-ev-msg",
										children: "Noch keine Messung für diesen Key"
									})
								]
							})]
						}) : null
					]
				})]
			})
		]
	});
}
// factory/ui/swarm-health.js
var bo = Object.freeze([
	{
		id: "running",
		label: "schmiedet",
		color: "var(--signal)",
		hex: "#d7ff3f",
		cadence: "fast",
		order: 0
	},
	{
		id: "verifying",
		label: "wägt ab",
		color: "var(--sky)",
		hex: "#78c8ff",
		cadence: "medium",
		order: 1
	},
	{
		id: "waiting",
		label: "harrt",
		color: "var(--warn)",
		hex: "#ffb84d",
		cadence: "steady",
		order: 2
	},
	{
		id: "failed",
		label: "gescheitert",
		color: "var(--bad)",
		hex: "#ff6259",
		cadence: "urgent",
		order: 3
	},
	{
		id: "healthy",
		label: "gestärkt",
		color: "var(--mint)",
		hex: "#6ef7c8",
		cadence: "calm",
		order: 4
	},
	{
		id: "idle",
		label: "ruht",
		color: "var(--dim)",
		hex: "#a19280",
		cadence: "ambient",
		order: 5
	}
]), xo = new Map(bo.map((e) => [e.id, e])), So = 12e4, Co = 3e4;
function wo(e) {
	let t = e?.finishedAt || e?.startedAt || e?.createdAt || 0, n = typeof t == "number" ? t : Date.parse(t);
	return Number.isFinite(n) ? n : 0;
}
function To(e, t = []) {
	let n = String(e?.id || ""), r = String(e?.role || ""), i = n === `role-${r}`;
	return t.filter((e) => e ? e.agentId ? e.agentId === n || i && e.role === r : e.role === r : !1).sort((e, t) => wo(t) - wo(e));
}
function Eo(e = {}, t = {}) {
	let n = String(e.role || ""), r = String(e.id || n || "agent"), i = Number(t.now || Date.now()), a = Array.isArray(t.jobs) ? t.jobs : [], o = t.currentJob || null, s = t.pingState instanceof Map ? t.pingState.get(n) : t.pingState?.[n] || null, c = t.runningRoles instanceof Set ? t.runningRoles : new Set(t.runningRoles || []), l = To(e, a), u = !!(o && (o.agentId && o.agentId === r || !o.agentId && o.role === n || r === `role-${n}`)), d = l.find((e) => e.state === "running") || (u ? o : null), f = !(d || !a.some((e) => e && e.role === n && e.state === "running" && e.agentId && e.agentId !== r)), p = !!d || c.has(n) && !f, m = "idle", h = "bereit im Atelier";
	if (p) {
		let e = tn(d || { state: "running" });
		e.id === "verifying" ? (m = "verifying", h = e.outcome === "cancelling" ? "Abbruch wird geprüft" : `Auftrag in ${e.label}`) : (m = "running", h = d?.task ? `arbeitet: ${String(d.task).slice(0, 48)}` : "arbeitet an Auftrag");
	} else {
		let e = l[0] || null, t = wo(e), n = t > 0 ? Math.max(0, i - t) : 0, r = e ? tn(e) : null, a = !(!e || r?.id !== "terminal" || r.outcome !== "failed" && r.outcome !== "blocked" && r.outcome !== "warn"), o = l.some((e) => e.state === "waiting" || e.state === "queued");
		a && (!t || n < So) ? (m = "failed", h = r.outcome === "blocked" ? "Auftrag blockiert" : r.outcome === "warn" ? "Abschluss mit Warnungen" : `Auftrag fehlgeschlagen (Exit ${e.exit ?? "—"})`) : o || s === "open" ? (m = "waiting", h = s === "open" ? "offener Ping wartet auf Abruf" : "Auftrag wartet in Queue/Delegation") : s === "fetched" || s === "seen" ? (m = "verifying", h = s === "fetched" ? "Ping abgerufen, wird geprüft" : "Ping gelesen, Antwort offen") : e && r?.outcome === "complete" && (!t || n < Co) && (m = "healthy", h = "Auftrag sauber abgeschlossen");
	}
	let g = xo.get(m) || xo.get("idle");
	return {
		agentId: r,
		role: n,
		state: g.id,
		label: g.label,
		color: g.color,
		hex: g.hex,
		cadence: g.cadence,
		reason: h
	};
}
function Do(e = [], t = {}) {
	let n = {
		running: 0,
		verifying: 0,
		waiting: 0,
		failed: 0,
		healthy: 0,
		idle: 0,
		total: 0
	}, r = /* @__PURE__ */ new Map();
	for (let i of e || []) {
		if (!i?.id) continue;
		let e = Eo(i, t);
		r.set(i.id, e), n[e.state] = (n[e.state] || 0) + 1, n.total += 1;
	}
	let i = t.connection?.state || "live", a = !!t.cooling, o = Math.max(0, Number(t.blocked?.missions || 0)), s = Math.max(0, Number(t.blocked?.jobs || 0)), c = o || s, l = "nominal", u = "Bühne ruhig", d = "var(--mint)";
	i === "offline" || n.failed > 0 ? (l = "critical", u = n.failed > 0 ? `${n.failed} Fehler` : "Offline", d = "var(--bad)") : c > 0 ? (l = "degraded", u = `${c} blockiert`, d = "var(--warn)") : n.waiting > 0 || a || i === "stale" ? (l = "degraded", u = n.waiting > 0 ? `${n.waiting} wartet` : a ? "Cooldown" : "Veraltet", d = "var(--warn)") : (n.running > 0 || n.verifying > 0) && (l = "active", u = n.running > 0 ? `${n.running} aktiv` : `${n.verifying} prüft`, d = "var(--signal)");
	let f = 100;
	if (n.total > 0 || c > 0) {
		let e = n.failed * 35 + n.waiting * 12 + c * 8 + (a ? 10 : 0) + (i === "offline" ? 40 : i === "stale" ? 15 : 0);
		f = Math.max(0, Math.min(100, Math.round(100 - e / Math.max(1, n.total > 2 ? Math.sqrt(n.total) : 1))));
	} else i === "offline" && (f = 0);
	return {
		counts: n,
		byAgentId: r,
		overall: l,
		overallLabel: u,
		overallColor: d,
		score: f,
		states: bo
	};
}
// factory/ui/l4-scene.js
function Oo(e = {}, t = {}, n = { threads: [] }, r = {}, i = Date.now()) {
	let a = e && typeof e == "object" ? e : {}, o = t && typeof t == "object" ? t : {}, s = n && typeof n == "object" ? n : { threads: [] }, c = r?.connection || {
		state: "live",
		error: null
	}, l = a.baseUrlHost || a.provider?.host || "", u = a.jobs || [], d = o.keys || [], f = d.reduce((e, t) => e + t.rpm, 0), p = Math.max(1, d.reduce((e, t) => e + t.learnedLimit, 0)), m = f / p, h = d.some((e) => e.cooldownMs), g = (e) => !!e && (e.state === "running" || !!a.running && e.id === a.running), _ = u.find((e) => g(e) && e.id === a.running) || u.find(g) || null, v = u.find((e) => e.finishedAt && i - new Date(e.finishedAt).getTime() < 8e3) || null, y = !!_ || !!v, b = u.find((e) => e.tokens > 0) || u[0] || null, x = _ ? Math.round((_.promptChars || 0) / 4) : b?.tokens || 0, S = _ ? "~" : "", C = b?.completion || 0, w = {
		open: 4,
		fetched: 3,
		seen: 2,
		done: 1
	}, T = /* @__PURE__ */ new Set(), E = /* @__PURE__ */ new Map(), D = /* @__PURE__ */ new Map(), O = s.threads || [];
	for (let e of O) {
		let t = /* @__PURE__ */ new Set([
			e.author,
			...(e.comments || []).map((e) => e.author),
			...(e.pings || []).map((e) => e.role)
		]);
		t.delete("main"), t.delete(null), t.delete(void 0);
		for (let e of t) T.add(e);
		for (let t of e.pings || []) {
			let e = w[t.state] ? t.state : "done";
			(w[e] || 0) > (w[D.get(t.role)] || 0) && D.set(t.role, e);
		}
		let n = [...t];
		for (let t = 0; t < n.length; t++) for (let r = t + 1; r < n.length; r++) {
			let i = [n[t], n[r]].sort().join("|"), a = E.get(i) || {
				count: 0,
				state: "done",
				topic: ""
			};
			a.count += 1, !a.topic && e.title && (a.topic = Xt(e.title, 22));
			for (let i of e.pings || []) {
				if (i.role !== n[t] && i.role !== n[r]) continue;
				let e = w[i.state] ? i.state : "done";
				w[e] > w[a.state] && (a.state = e);
			}
			E.set(i, a);
		}
	}
	let k = [.../* @__PURE__ */ new Set([
		...u.slice(0, 24).map((e) => e.role),
		...T,
		...a.dynamic || []
	])], A = (a.agents || []).filter((e) => e.state === "active"), j = (a.agents || []).slice(), M = /* @__PURE__ */ new Set(), ee = /* @__PURE__ */ new Set();
	for (let e of u) g(e) && (e.agentId && M.add(e.agentId), e.role && ee.add(e.role));
	let te = (e) => M.has(e.id) ? 4 : ee.has(e.role) ? 3 : D.get(e.role) === "open" ? 2 : +((e.jobs || 0) > 0), N = j.sort((e, t) => te(t) - te(e) || (t.jobs || 0) - (e.jobs || 0) || (t.tokens || 0) - (e.tokens || 0) || String(e.id).localeCompare(String(t.id))), P = new Set(N.map((e) => e.role));
	for (let e of ee) P.has(e) || (N.unshift({
		id: "role-" + e,
		role: e,
		owner: "main",
		jobs: 0,
		tokens: 0,
		state: "active"
	}), P.add(e));
	let F = N.length ? N : k.map((e) => ({
		id: "role-" + e,
		role: e,
		owner: "main",
		jobs: 0,
		tokens: 0,
		state: "declared"
	})), ne = /* @__PURE__ */ new Map(), re = /* @__PURE__ */ new Map();
	for (let e of F) {
		let t = re.get(e.role) || [];
		t.push(e), re.set(e.role, t);
	}
	for (let e of re.values()) e.length < 2 || e.forEach((e, t) => {
		let n = Number(e.seat ?? e.slot), r = Number.isFinite(n) ? n < 1 ? n + 1 : n : t + 1;
		ne.set(e.id, "Sitz " + r);
	});
	let ie = Math.max(1, Math.ceil(F.length / 9)), ae = Math.min(ie - 1, Math.max(0, Number(r?.agentPage) || 0)), I = F.slice(ae * 9, (ae + 1) * 9), oe = /* @__PURE__ */ new Map();
	for (let e of I) oe.has(e.role) || oe.set(e.role, e.id);
	let se = new Map(u.map((e) => [e.id, e.role])), ce = en({
		nodes: I,
		jobs: u,
		pairs: E,
		runningRoles: ee,
		pingState: D,
		roleOfJob: se,
		nodeOfRole: oe
	}), le = ce.posOf, L = ce.nodeTiers, ue = ce.hierarchyActive, de = [], fe = /* @__PURE__ */ new Set();
	for (let e of u) {
		if (!e.parentId) continue;
		let t = se.get(e.parentId);
		if (!t) continue;
		let n = oe.get(t), r = oe.get(e.role);
		if (!n || !r || n === r) continue;
		let i = t + ">" + e.role;
		if (fe.has(i)) continue;
		fe.add(i);
		let a = le.get(n), o = le.get(r);
		a && o && de.push({
			id: e.id,
			parentId: e.parentId,
			fromId: n,
			toId: r,
			parentRole: t,
			childRole: e.role,
			fromPos: a,
			toPos: o,
			task: Xt(e.task, 24),
			state: e.state || "queued",
			isLive: e.state === "running" || e.state === "waiting" || e.state === "queued"
		});
	}
	let R = O.filter((e) => e.author === "main").length + O.reduce((e, t) => e + (t.comments || []).filter((e) => e.author === "main").length, 0), z = Jt(m, h), pe = z === "bad" ? "var(--bad)" : z === "warm" ? "var(--warn)" : "var(--signal)", me = Yt(x), he = Yt(C), ge = (m > .75 ? .9 : 1.6) + "s", _e = K(r?.progression || null), B = na(r?.progression || null, r?.teamSlots || []), ve = Do(F, {
		jobs: u,
		currentJob: _,
		pingState: D,
		runningRoles: ee,
		now: i,
		connection: c,
		cooling: h,
		blocked: {
			missions: Number(a.blockedMissions || 0),
			jobs: Number(a.blockedJobs || 0),
			escalations: Number(a.openEscalations || 0)
		}
	}), ye = a.missions?.current || null, be = _?.agentId || (_?.role ? oe.get(_.role) : null), xe = be ? le.get(be) : null, Se = xe ? {
		nx: Number((xe.x / Wt).toFixed(3)),
		ny: Number((1 - xe.y / 560).toFixed(3))
	} : {
		nx: .48,
		ny: .52
	};
	return {
		now: i,
		host: l,
		jobs: u,
		keys: d,
		threads: O,
		totalRpm: f,
		limit: p,
		ratio: m,
		cooling: h,
		color: z,
		stroke: pe,
		dur: ge,
		upW: me,
		downW: he,
		upTok: x,
		upEst: S,
		downTok: C,
		live: y,
		currentJob: _,
		recentJob: v,
		activeAgents: A,
		nodes: I,
		agentTotal: F.length,
		agentPage: ae,
		agentPages: ie,
		agentPageSize: 9,
		seatTagById: ne,
		pairs: E,
		pingState: D,
		runningRoles: ee,
		posOf: le,
		nodeTiers: L,
		hierarchyActive: ue,
		delegations: de,
		mission: ye,
		nodeOfRole: oe,
		roleOfJob: se,
		mainPosts: R,
		provider: a.provider || null,
		routingStrategy: o.strategy || "spread",
		activeModel: o.activeModel || a.modell || a.provider?.model || "",
		providersCount: Array.isArray(o.providers) ? o.providers.length : 1,
		focusPoint: Se,
		running: a.running || null,
		dynamic: a.dynamic || [],
		dx: Gt.dx,
		dy: Gt.dy,
		px: Kt.px,
		py: Kt.py,
		connection: c,
		progression: _e,
		swarmProgress: B,
		swarmHealth: ve,
		recentEvents: Array.isArray(r?.recentEvents) ? r.recentEvents : []
	};
}
// factory/web/AgentIcon.jsx
function ko({ role: e, state: t = "idle", className: n = "", title: r = "" }) {
	let i = St(e), a = ["agent-icon", n].filter(Boolean).join(" ");
	return /* @__PURE__ */ (0, U.jsx)("svg", {
		className: a,
		viewBox: "0 0 24 24",
		role: r ? "img" : void 0,
		"aria-label": r || void 0,
		"aria-hidden": r ? void 0 : "true",
		"data-icon": i.id,
		"data-state": t,
		"data-fallback": i.fallback ? "1" : void 0,
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round",
		strokeLinejoin: "round",
		children: i.paths.map((e, t) => /* @__PURE__ */ (0, U.jsx)("path", { d: e }, t))
	});
}
// factory/web/ui/agent/AgentFace.jsx
function Ao({ role: e, pool: t = null, state: n = "idle", variant: r = "auto" }) {
	let i = (0, _.useMemo)(() => Dt(e, t, r), [
		e,
		t,
		r
	]), a = (0, _.useMemo)(() => i.variant === "auto" ? [uo(t, n), i.face].filter(Boolean) : i.face ? [i.face] : [], [
		t,
		n,
		i
	]), [o, s] = (0, _.useState)(0), c = a.join("|");
	(0, _.useEffect)(() => {
		s(0);
	}, [c]);
	let l = a[o];
	return /* @__PURE__ */ (0, U.jsxs)("span", {
		className: "pn-face",
		"data-face": l ? "art" : "icon",
		"data-variant": i.variant,
		children: [l ? /* @__PURE__ */ (0, U.jsx)("img", {
			src: l,
			alt: "",
			draggable: "false",
			onError: () => s((e) => e + 1)
		}) : /* @__PURE__ */ (0, U.jsx)(ko, {
			role: e,
			state: n,
			className: "pn-face-icon"
		}), /* @__PURE__ */ (0, U.jsx)("span", {
			className: "pn-state-dot is-" + n,
			"aria-hidden": "true"
		})]
	});
}
// factory/web/ui/agent/AgentPager.jsx
function jo({ page: e = 0, pages: t = 1, total: n = 0, pageSize: r = 9, onPage: i = () => {} }) {
	if (t <= 1) return null;
	let a = e * r + 1, o = Math.min(n, (e + 1) * r);
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "pn-pager",
		role: "group",
		"aria-label": "Agenten-Seite",
		children: [
			/* @__PURE__ */ (0, U.jsx)("button", {
				type: "button",
				onClick: () => i(Math.max(0, e - 1)),
				disabled: e <= 0,
				"aria-label": "Vorherige Agenten",
				children: "‹"
			}),
			/* @__PURE__ */ (0, U.jsxs)("span", { children: [
				a,
				"–",
				o,
				" von ",
				n
			] }),
			/* @__PURE__ */ (0, U.jsx)("button", {
				type: "button",
				onClick: () => i(Math.min(t - 1, e + 1)),
				disabled: e >= t - 1,
				"aria-label": "Naechste Agenten",
				children: "›"
			})
		]
	});
}
// factory/web/ui/stage/OwnerPlate.jsx
function Mo({ left: e, top: t, state: n = "idle", busy: r = !1, variant: i = "auto" }) {
	let a = vt("orchestrator");
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "pn-owner",
		style: {
			left: e,
			top: t
		},
		children: [/* @__PURE__ */ (0, U.jsx)("span", {
			className: "pn-owner-face",
			"aria-hidden": "true",
			children: /* @__PURE__ */ (0, U.jsx)(Ao, {
				role: "orchestrator",
				state: n,
				variant: i
			})
		}), /* @__PURE__ */ (0, U.jsxs)("span", {
			className: "pn-owner-copy",
			children: [
				/* @__PURE__ */ (0, U.jsx)("b", { children: a.name }),
				/* @__PURE__ */ (0, U.jsx)("i", { children: "Orchestrator" }),
				/* @__PURE__ */ (0, U.jsx)("em", { children: r ? "fuehrt den Lauf" : "bereit" })
			]
		})]
	});
}
// factory/web/ui/stage/useStageDepth.js
function No({ reducedMotion: e = !1, qualityTier: t = "full" } = {}) {
	let n = (0, _.useRef)(null), r = (0, _.useRef)(0), i = (0, _.useRef)({
		x: 0,
		y: 0
	}), a = (e, t) => {
		let r = n.current;
		r?.style?.setProperty && (r.style.setProperty("--pn-dx", e.toFixed(3)), r.style.setProperty("--pn-dy", t.toFixed(3)));
	}, o = () => {
		r.current && cancelAnimationFrame(r.current), r.current = 0, i.current = {
			x: 0,
			y: 0
		}, a(0, 0);
	};
	return (0, _.useEffect)(() => {
		(e || t === "not") && o();
	}, [e, t]), (0, _.useEffect)(() => () => {
		r.current && cancelAnimationFrame(r.current);
	}, []), {
		stageRef: n,
		onPointerMove: (n) => {
			if (e || t === "not") return;
			let o = n.currentTarget.getBoundingClientRect();
			o.width && o.height && (i.current = {
				x: ((n.clientX - o.left) / o.width - .5) * 2,
				y: ((n.clientY - o.top) / o.height - .5) * 2
			}, r.current ||= requestAnimationFrame(() => {
				r.current = 0, a(i.current.x, i.current.y);
			}));
		},
		reset: o
	};
}
// factory/web/ui/stage/RoomStage.jsx
function Po({ situation: e = "morning", reducedMotion: t = !1 }) {
	let n = no(e), [r, i] = (0, _.useState)(() => /* @__PURE__ */ new Set()), [a, o] = (0, _.useState)(0), s = (0, _.useRef)(n);
	(0, _.useEffect)(() => {
		s.current !== n && (s.current = n, t || o((e) => e + 1));
	}, [n, t]);
	let c = [ro(n), io(n)].find((e) => !r.has(e)) || null, l = eo[n], u = (e) => i((t) => {
		let n = new Set(t);
		return n.add(e), n;
	});
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "pn-room" + (a && !t ? " has-wipe" : ""),
		"data-situation": n,
		"data-room": c ? "live" : "empty",
		children: [
			c ? /* @__PURE__ */ (0, U.jsx)("img", {
				className: "pn-room-img",
				src: c,
				alt: "",
				"aria-hidden": "true",
				draggable: "false",
				style: { filter: l?.filter || "none" },
				onError: () => u(c)
			}) : null,
			/* @__PURE__ */ (0, U.jsx)("div", {
				className: "pn-room-props",
				"aria-hidden": "true",
				children: so.map((e) => /* @__PURE__ */ (0, U.jsx)("img", {
					className: e.className,
					src: oo(e.id),
					alt: "",
					draggable: "false",
					style: { height: e.height },
					onError: (e) => {
						e.currentTarget.style.display = "none";
					}
				}, e.id))
			}),
			a && !t ? /* @__PURE__ */ (0, U.jsx)("div", { className: "pn-room-wipe" }, a) : null,
			/* @__PURE__ */ (0, U.jsx)("div", {
				className: "pn-room-veil",
				"aria-hidden": "true"
			})
		]
	});
}
// factory/web/ui/stage/SkillFx.jsx
function Fo(e) {
	if (e === "dashed") return "6 4";
	if (e === "dotted") return "2 4";
	if (e === "orbit") return "10 5";
}
function Io({ act: e, x: t, y: n, index: r }) {
	let i = $i(e.animationSpec), a = !!e.isSecretPower, o = a ? 3 : Number(e.level) >= 2 ? 2 : 1, s = 40 + r * 5 + (a ? 8 : 0), c = Fo(i.trailStyle), l = ta(i.auraShape, t, n, s), u = a ? Math.min(10, i.particleCount * 2) : Math.min(8, i.particleCount);
	return /* @__PURE__ */ (0, U.jsxs)("g", {
		className: "skill-custom-fx preset-" + i.preset + " shape-" + i.auraShape + " intensity-" + i.intensity + " sfx-tier-" + o + (a ? " is-fusion" : ""),
		"data-skill-fx": e.skillKey,
		"data-skill-tier": o,
		style: {
			"--fx-c1": i.primaryColor,
			"--fx-c2": i.secondaryColor,
			"--fx-dur": Math.max(900, i.durationMs) + "ms"
		},
		children: [
			l ? /* @__PURE__ */ (0, U.jsx)("path", {
				className: "skill-fx-shape",
				d: l,
				strokeDasharray: c
			}) : /* @__PURE__ */ (0, U.jsx)("circle", {
				className: "skill-fx-shape",
				cx: t,
				cy: n,
				r: s,
				strokeDasharray: c
			}),
			i.auraShape === "wave" || a ? /* @__PURE__ */ (0, U.jsx)("circle", {
				className: "skill-fx-shape is-outer",
				cx: t,
				cy: n,
				r: s + 6,
				strokeDasharray: c
			}) : null,
			o >= 2 ? /* @__PURE__ */ (0, U.jsx)("g", {
				className: "sfx-orbit",
				style: {
					"--sfx-cx": t + "px",
					"--sfx-cy": n + "px"
				},
				children: Array.from({ length: u }, (e, r) => {
					let o = Math.PI * 2 / u * r - Math.PI / 2, c = (t + Math.cos(o) * (s + 1)).toFixed(1), l = (n + Math.sin(o) * (s + 1)).toFixed(1), d = (r * (i.durationMs / Math.max(2, u)) * .45).toFixed(0);
					return /* @__PURE__ */ (0, U.jsx)("circle", {
						className: "skill-fx-particle",
						cx: c,
						cy: l,
						r: i.intensity >= 3 || a ? 2.8 : 2.2,
						style: { "--fx-delay": d + "ms" }
					}, r);
				})
			}) : null,
			a ? /* @__PURE__ */ (0, U.jsx)("circle", {
				className: "sfx-gravity",
				cx: t,
				cy: n,
				r: s + 12
			}) : null,
			/* @__PURE__ */ (0, U.jsx)("circle", {
				className: "sfx-anchor",
				cx: t,
				cy: n + 30,
				r: a ? 2 : 1.5
			})
		]
	});
}
function q({ nodes: e = [], posOf: t, jobs: n = [], progression: r = null, recentEvents: i = [], now: a }) {
	let o = (0, _.useMemo)(() => K(r), [r]), s = (0, _.useMemo)(() => {
		let r = [];
		for (let s of e) {
			let e = t?.get(s.id);
			if (!e) continue;
			let c = ea(s, n, o, i, a);
			c.length && r.push({
				id: s.id,
				x: e.x,
				y: e.y,
				activations: c
			});
		}
		return r;
	}, [
		e,
		t,
		n,
		o,
		i,
		a
	]);
	return s.length ? /* @__PURE__ */ (0, U.jsx)("g", {
		className: "pn-fx",
		"aria-hidden": "true",
		children: s.map((e) => e.activations.slice(0, 2).map((t, n) => /* @__PURE__ */ (0, U.jsx)(Io, {
			act: t,
			x: e.x,
			y: e.y,
			index: n
		}, e.id + ":" + (t.skillKey || n) + ":" + n)))
	}) : null;
}
// factory/web/ui/stage/SwarmStage.jsx
var J = new Map(bo.map((e) => [e.id, e]));
function Lo(e) {
	let [t, n] = (0, _.useState)(() => /* @__PURE__ */ new Date());
	return (0, _.useEffect)(() => {
		let e = setInterval(() => n(/* @__PURE__ */ new Date()), 6e4);
		return () => clearInterval(e);
	}, []), (0, _.useMemo)(() => ao(t, e), [t, e]);
}
function Ro(e, t) {
	return `${(Number(e) || 0) / t * 100}%`;
}
function zo(e, t) {
	return `${Math.min(.72, Math.max(.18, (Number(e) || 0) / t)) * 100}%`;
}
function Bo({ from: e, to: t, state: n = "idle", live: r = !1 }) {
	return !e || !t ? null : /* @__PURE__ */ (0, U.jsx)("line", {
		x1: e.x,
		y1: e.y,
		x2: t.x,
		y2: t.y,
		className: "pn-wire is-" + n + (r ? " is-live" : "")
	});
}
function Vo({ x: e, y: t, kind: n, label: r, detail: i, title: a }) {
	let o = (e, t, n) => Math.min(n, Math.max(t, e)), s = o(Number(e) / Wt * 100, 0, 100), c = o(Number(t) / 560 * 100, 0, 100), l = s > 78 ? "right" : s < 22 ? "left" : "center", u = c > 74 ? "bottom" : c < 26 ? "top" : "center", d = {};
	return l === "right" ? d.right = `${100 - s}%` : d.left = `${s}%`, u === "bottom" ? d.bottom = `${100 - c}%` : d.top = `${c}%`, /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "pn-service is-" + n + " is-x-" + l + " is-y-" + u,
		style: d,
		"aria-label": a ? `${r}: ${i} (${a})` : `${r}: ${i}`,
		title: a || void 0,
		children: [
			/* @__PURE__ */ (0, U.jsx)("span", {
				className: "pn-service-dot",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, U.jsx)("b", { children: r }),
			/* @__PURE__ */ (0, U.jsx)("i", { children: i })
		]
	});
}
function Ho({ store: e, stageBridge: t }) {
	let n = (0, _.useMemo)(() => e.selectors.stage(e.getState()), []), [r, i] = (0, _.useState)(n), [a, o] = (0, _.useState)(() => Date.now()), [s, c] = (0, _.useState)(null), [l, u] = (0, _.useState)("auto"), { stageRef: d, onPointerMove: f, reset: p } = No({
		reducedMotion: r.reducedMotion,
		qualityTier: r.qualityTier
	});
	(0, _.useEffect)(() => {
		i(e.selectors.stage(e.getState()));
		let t = e.subscribeSelector(e.selectors.stage, (e) => i(e), Je), n = setInterval(() => o(Date.now()), 15e3);
		return () => {
			t(), clearInterval(n);
		};
	}, [e]);
	let [m, h] = (0, _.useState)(0), g = r.status || {
		jobs: [],
		agents: []
	}, v = (0, _.useMemo)(() => Oo(g, r.routing || { keys: [] }, r.board || { threads: [] }, {
		...r,
		recentEvents: r.recentEvents || [],
		agentPage: m
	}, a), [
		g,
		r,
		a,
		m
	]);
	(0, _.useEffect)(() => {
		v.agentPage !== m && h(v.agentPage);
	}, [v.agentPage, m]);
	let y = Lo(g.jobs || []), b = eo[y]?.label || y, x = (0, _.useMemo)(() => Ne(g.agents || []), [g.agents]), S = {
		x: 58,
		y: 280
	}, C = r.routing?.keys || [], w = C.reduce((e, t) => e + (t.rpm || 0), 0), T = Math.max(1, C.reduce((e, t) => e + (t.learnedLimit || 0), 0)), E = v.nodes || [], D = E.every((e) => v.posOf.get(e.id)), O = v.seatTagById || /* @__PURE__ */ new Map(), k = (e) => {
		let t = yt(e);
		return t && t !== V(e) ? t : "";
	}, A = (t) => {
		t && e.openAgentDossier(t, null).catch((t) => e.showToast("Agent nicht lesbar: " + t.message));
	};
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		ref: d,
		className: "pn-stage",
		onPointerMove: f,
		onPointerLeave: p,
		onPointerCancel: p,
		"data-room-state": y,
		"data-nodes": E.length,
		"data-hover": s || void 0,
		"data-live": v.currentJob ? "1" : "0",
		children: [/* @__PURE__ */ (0, U.jsx)("div", {
			className: "pn-stage-bleed",
			"aria-hidden": "true",
			children: /* @__PURE__ */ (0, U.jsx)("img", {
				src: ro(y),
				alt: "",
				draggable: "false",
				onError: (e) => {
					e.currentTarget.parentElement.style.display = "none";
				}
			})
		}), /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "pn-arena",
			children: [
				/* @__PURE__ */ (0, U.jsx)(Po, {
					situation: y,
					reducedMotion: !!r.reducedMotion
				}),
				/* @__PURE__ */ (0, U.jsxs)("svg", {
					className: "pn-wires",
					viewBox: `0 0 ${Wt} 560`,
					preserveAspectRatio: "none",
					"aria-hidden": "true",
					children: [
						D ? E.map((e) => /* @__PURE__ */ (0, U.jsx)(Bo, {
							from: S,
							to: v.posOf.get(e.id),
							state: v.swarmHealth?.byAgentId?.get(e.id)?.state || "idle",
							live: !!v.currentJob
						}, "owner-" + e.id)) : null,
						/* @__PURE__ */ (0, U.jsx)(q, {
							nodes: D ? E : [],
							posOf: v.posOf,
							jobs: g.jobs || [],
							progression: r.progression,
							recentEvents: r.recentEvents || [],
							now: a
						}),
						D ? [...v.pairs].map(([e, t]) => {
							let [n, r] = e.split("|"), i = v.nodeOfRole.get(n), a = v.nodeOfRole.get(r);
							return /* @__PURE__ */ (0, U.jsx)(Bo, {
								from: v.posOf.get(i),
								to: v.posOf.get(a),
								state: t.state
							}, "pair-" + e);
						}) : null
					]
				}),
				/* @__PURE__ */ (0, U.jsx)(Mo, {
					left: `clamp(52px, ${Ro(S.x, Wt)}, calc(100% - 52px))`,
					top: zo(S.y, 560),
					busy: !!v.currentJob,
					variant: l
				}),
				D ? E.map((e) => {
					let n = x.get(e.id) || null, i = vt(e.role, n), a = v.swarmHealth?.byAgentId?.get(e.id)?.state || "idle", o = J.get(a) || J.get("idle"), u = r.healthFilter && a !== r.healthFilter, d = r.focusAgent === e.id;
					return /* @__PURE__ */ (0, U.jsxs)("button", {
						type: "button",
						className: "pn-node" + (u ? " is-dim" : "") + (d ? " is-focus" : "") + (s === e.id ? " is-hover" : ""),
						"data-agent": e.id,
						"data-role": e.role,
						"data-cast": we(e.role),
						"data-state": a,
						style: {
							left: Ro(v.posOf.get(e.id).x, Wt),
							top: zo(v.posOf.get(e.id).y, 560),
							"--ring": i.accent
						},
						onClick: () => A(e.id),
						onPointerDown: (e) => {
							try {
								e.currentTarget.setPointerCapture?.(e.pointerId);
							} catch {}
						},
						onPointerEnter: () => {
							c(e.id), t?.setPointerTarget?.(e.id);
						},
						onPointerLeave: () => {
							c(null), t?.setPointerTarget?.(null);
						},
						onFocus: () => {
							c(e.id), t?.setPointerTarget?.(e.id);
						},
						onBlur: () => {
							c(null), t?.setPointerTarget?.(null);
						},
						title: [
							i.name,
							k(e.role),
							O.get(e.id),
							o.label
						].filter(Boolean).join(" · "),
						"aria-label": [
							i.name,
							k(e.role),
							O.get(e.id),
							o.label
						].filter(Boolean).join(", "),
						children: [/* @__PURE__ */ (0, U.jsx)(Ao, {
							role: e.role,
							pool: n,
							state: a,
							variant: l
						}), /* @__PURE__ */ (0, U.jsxs)("span", {
							className: "pn-plate",
							children: [/* @__PURE__ */ (0, U.jsxs)("b", { children: [i.name, O.has(e.id) ? " · " + O.get(e.id) : ""] }), /* @__PURE__ */ (0, U.jsx)("em", {
								className: "pn-word is-" + a,
								children: o.label
							})]
						})]
					}, e.id);
				}) : null,
				E.length ? null : /* @__PURE__ */ (0, U.jsx)("p", {
					className: "pn-empty",
					children: "Keine Agenten im Werk. Die Buehne bleibt leer, bis Arbeit da ist."
				}),
				/* @__PURE__ */ (0, U.jsx)(Vo, {
					x: v.dx,
					y: v.dy,
					kind: "daemon",
					label: "Daemon",
					detail: !Number.isFinite(v.ratio) || v.ratio <= 0 ? "ruht" : "Auslastung " + Math.round(v.ratio * 100) + " %"
				}),
				/* @__PURE__ */ (0, U.jsx)(Vo, {
					x: v.px,
					y: v.py,
					kind: "provider",
					label: "Provider",
					detail: `${w} von ${T} Anfragen`,
					title: v.activeModel || "kein Modell"
				}),
				/* @__PURE__ */ (0, U.jsx)(jo, {
					page: v.agentPage,
					pages: v.agentPages,
					total: v.agentTotal,
					pageSize: v.agentPageSize,
					onPage: h
				}),
				/* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "pn-visual-toggle",
					onClick: () => u((e) => e === "auto" ? "portrait" : e === "portrait" ? "icon" : "auto"),
					title: "Darstellung der Agenten wechseln: Auto, Portraet, Zeichen",
					"aria-label": "Darstellung: " + l + ". Klicken zum Wechseln.",
					children: l === "auto" ? "Auto" : l === "portrait" ? "Portraet" : "Zeichen"
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "pn-situation",
					title: "Situation der Buehne (Uhr und letzter Fehlschlag)",
					children: b
				})
			]
		})]
	});
}
// factory/ui/bureau-layout.js
var Uo = 1060, Wo = Object.freeze([
	Object.freeze({
		id: "ceo",
		label: "CEO",
		kind: "suite",
		x: 20,
		y: 56,
		w: 190,
		h: 274,
		handoff: [110, 500],
		talk: [110, 486]
	}),
	Object.freeze({
		id: "office",
		label: "Office",
		kind: "desk",
		x: 220,
		y: 56,
		w: 280,
		h: 274,
		handoff: [360, 500],
		talk: [360, 486]
	}),
	Object.freeze({
		id: "workshop",
		label: "Workshop",
		kind: "workshop",
		x: 510,
		y: 56,
		w: 250,
		h: 274,
		handoff: [635, 500],
		talk: [635, 486]
	}),
	Object.freeze({
		id: "wall",
		label: "Monitor Wall",
		kind: "wall",
		x: 770,
		y: 56,
		w: 270,
		h: 274,
		handoff: [905, 500],
		talk: [905, 486]
	}),
	Object.freeze({
		id: "social",
		label: "Social",
		kind: "lounge",
		x: 20,
		y: 340,
		w: 290,
		h: 210,
		handoff: [165, 520],
		talk: [165, 505]
	}),
	Object.freeze({
		id: "corridor",
		label: "Corridor",
		kind: "aisle",
		x: 320,
		y: 340,
		w: 380,
		h: 210,
		handoff: [510, 535],
		talk: [510, 520]
	}),
	Object.freeze({
		id: "forge",
		label: "Skill Forge",
		kind: "forge",
		x: 710,
		y: 340,
		w: 330,
		h: 210,
		handoff: [865, 520],
		talk: [865, 505]
	})
]), Go = Object.freeze([
	Object.freeze({
		id: "ceo-1",
		room: "ceo",
		x: 110,
		y: 330,
		scale: .92,
		layer: "back",
		desk: null
	}),
	Object.freeze({
		id: "office-1",
		room: "office",
		x: 270,
		y: 330,
		scale: .9,
		layer: "back",
		desk: null
	}),
	Object.freeze({
		id: "office-2",
		room: "office",
		x: 380,
		y: 330,
		scale: .94,
		layer: "back",
		desk: null
	}),
	Object.freeze({
		id: "office-3",
		room: "office",
		x: 470,
		y: 330,
		scale: .9,
		layer: "back",
		desk: null
	}),
	Object.freeze({
		id: "workshop-1",
		room: "workshop",
		x: 560,
		y: 330,
		scale: .9,
		layer: "back",
		desk: null
	}),
	Object.freeze({
		id: "workshop-2",
		room: "workshop",
		x: 650,
		y: 330,
		scale: .94,
		layer: "back",
		desk: null
	}),
	Object.freeze({
		id: "workshop-3",
		room: "workshop",
		x: 730,
		y: 330,
		scale: .9,
		layer: "back",
		desk: null
	}),
	Object.freeze({
		id: "wall-1",
		room: "wall",
		x: 850,
		y: 330,
		scale: .9,
		layer: "back",
		desk: null
	}),
	Object.freeze({
		id: "wall-2",
		room: "wall",
		x: 970,
		y: 330,
		scale: .94,
		layer: "back",
		desk: null
	}),
	Object.freeze({
		id: "social-1",
		room: "social",
		x: 90,
		y: 508,
		scale: .66,
		layer: "front",
		desk: null
	}),
	Object.freeze({
		id: "social-2",
		room: "social",
		x: 205,
		y: 508,
		scale: .64,
		layer: "front",
		desk: null
	}),
	Object.freeze({
		id: "social-3",
		room: "social",
		x: 300,
		y: 508,
		scale: .62,
		layer: "front",
		desk: null
	}),
	Object.freeze({
		id: "corridor-1",
		room: "corridor",
		x: 455,
		y: 520,
		scale: .6,
		layer: "front",
		desk: null
	}),
	Object.freeze({
		id: "corridor-2",
		room: "corridor",
		x: 570,
		y: 520,
		scale: .58,
		layer: "front",
		desk: null
	}),
	Object.freeze({
		id: "forge-1",
		room: "forge",
		x: 805,
		y: 508,
		scale: .64,
		layer: "front",
		desk: null
	}),
	Object.freeze({
		id: "forge-2",
		room: "forge",
		x: 930,
		y: 508,
		scale: .6,
		layer: "front",
		desk: null
	})
]), Ko = Object.freeze({
	orchestrator: "ceo",
	main: "office",
	"department-manager": "office",
	kontext: "office",
	basher: "workshop",
	harden: "workshop",
	atomizer: "workshop",
	publish: "workshop",
	preflight: "workshop",
	"post-commit": "workshop",
	"git-rebaser": "workshop",
	runner: "corridor",
	"file-picker": "corridor",
	"export-mapper": "corridor",
	gate: "corridor",
	"git-scout": "corridor",
	"team-lead": "social",
	thinker: "social",
	harvest: "social",
	reason: "social",
	"red-team": "social",
	"git-conflict-thinker": "social",
	"evil-twin": "social",
	editor: "forge",
	distill: "forge",
	synthesize: "forge",
	compress: "forge",
	"function-mapper": "forge",
	"static-analyst": "wall",
	"code-searcher": "wall",
	"code-researcher": "wall",
	"test-agent": "wall",
	crosscheck: "wall",
	"git-integrator": "wall"
}), qo = Object.freeze({
	orchestrator: "ceo-1",
	main: "office-1",
	editor: "forge-1",
	"evil-twin": "social-1",
	crosscheck: "wall-1"
});
function Jo(e) {
	return Wo.find((t) => t.id === e) || null;
}
function Yo(e) {
	let t = 0;
	for (let n of String(e || "")) t = t * 31 + n.charCodeAt(0) >>> 0;
	return t;
}
function Xo(e) {
	return Ko[String(e || "")] || Wo[Yo(e) % Wo.length].id;
}
function Zo(e) {
	return Go.filter((t) => t.room === e);
}
function Qo(e = []) {
	let t = /* @__PURE__ */ new Set(), n = /* @__PURE__ */ new Map(), r = [...e].sort((e, t) => +!qo[we(e.role)] - !qo[we(t.role)] || String(e.id).localeCompare(String(t.id)));
	for (let e of r) {
		let r = we(e.role), i = qo[r], a = i ? Go.find((e) => e.id === i && !t.has(e.id)) : null, o = Xo(r), s = Zo(o).filter((e) => !t.has(e.id)), c = Go.filter((e) => !t.has(e.id)), l = a || s[0] || c[0] || null;
		if (l) {
			t.add(l.id), n.set(String(e.id), l);
			continue;
		}
		let u = n.size;
		n.set(String(e.id), {
			id: `overflow-${u}`,
			room: o,
			x: 40 + u % 8 * 128,
			y: 548 - Math.floor(u / 8) * 16,
			scale: .72,
			layer: "front",
			desk: null,
			overflow: !0
		});
	}
	return n;
}
function $o(e, t) {
	let n = {
		x: e.x,
		y: e.y
	};
	if (!t || t.x === n.x && t.y === n.y) return [n];
	let r = Math.min(500, Math.max(n.y, t.y)), i = [n];
	return n.y !== r && i.push({
		x: n.x,
		y: r
	}), t.x !== n.x && i.push({
		x: t.x,
		y: r
	}), i.push({
		x: t.x,
		y: t.y
	}), i;
}
function es(e, t) {
	let n = Jo(e.room);
	return n ? t === "walk" ? {
		x: n.handoff[0],
		y: n.handoff[1]
	} : t === "talk" ? {
		x: n.talk[0],
		y: n.talk[1]
	} : {
		x: e.x,
		y: e.y
	} : {
		x: e.x,
		y: e.y
	};
}
// factory/ui/bureau-projection.js
var ts = Object.freeze([
	"idle",
	"work",
	"walk",
	"talk",
	"review",
	"cheer",
	"waiting",
	"failed",
	"done"
]);
Object.freeze([
	"live",
	"stale",
	"reconnecting",
	"offline",
	"replay",
	"truncated",
	"missing"
]);
var ns = Object.freeze({
	idle: "bereit",
	work: "bei der Arbeit",
	walk: "unterwegs",
	talk: "im Gespraech",
	review: "prueft",
	cheer: "freut sich",
	waiting: "wartet",
	failed: "gescheitert",
	done: "fertig"
});
function rs(e, t, n) {
	let r = we(e.role), i = n.pingState.get(r) || null;
	return t.state === "failed" ? "failed" : i === "open" || i === "fetched" || i === "seen" || n.talkRoles.has(r) ? "talk" : n.jobs.some((e) => we(e.role) === r && String(e.state || "") === "queued") ? "walk" : t.state === "waiting" ? "waiting" : t.state === "verifying" ? "review" : t.state === "running" ? tn(n.currentJob || e.currentJob || { state: "running" }).id === "verifying" ? "review" : "work" : t.state === "healthy" ? "cheer" : n.jobs.some((e) => we(e.role) === r && ["complete", "done"].includes(String(e.state || ""))) ? "done" : "idle";
}
function is({ status: e = {}, routing: t = {}, board: n = {}, connection: r = {}, focusZone: i = null, now: a = Date.now() } = {}) {
	let o = Array.isArray(e.agents) ? e.agents : [], s = Array.isArray(e.jobs) ? e.jobs : [], c = e.missions?.current?.job || null, l = /* @__PURE__ */ new Map();
	for (let [t, n] of Object.entries(e.pings || {})) l.set(we(t), n);
	let u = new Set(s.filter((e) => e.state === "running").map((e) => we(e.role))), d = /* @__PURE__ */ new Set();
	for (let e of Array.isArray(n.threads) ? n.threads : []) {
		for (let t of e.pings || []) [
			"open",
			"fetched",
			"seen"
		].includes(String(t.state || "open")) && d.add(we(t.role));
		for (let t of e.comments || []) {
			let e = Date.parse(t.at || t.createdAt || "");
			Number.isFinite(e) && a - e >= 0 && a - e < 12e4 && d.add(we(t.author));
		}
	}
	let f = {
		jobs: s,
		currentJob: c,
		pingState: l,
		runningRoles: u,
		talkRoles: d,
		now: a,
		connection: r,
		blocked: {
			missions: Number(e.blockedMissions || 0),
			jobs: Number(e.blockedJobs || 0)
		}
	}, p = r.state ? String(r.state) : "live", m = Qo(o), h = /* @__PURE__ */ new Map();
	for (let e of o) {
		let t = m.get(String(e.id))?.room || "office", n = h.get(t) || [];
		n.push(e), h.set(t, n);
	}
	let g = Wo.map((e) => ({
		...e,
		focus: [e.x + e.w / 2, e.y + e.h / 2],
		count: (h.get(e.id) || []).length,
		active: i === e.id,
		dimmed: !!(i && i !== e.id)
	})), _ = [];
	for (let e of o) {
		let t = m.get(String(e.id));
		if (!t) continue;
		let n = Te(e.role), r = rs(e, Eo(e, f), f), a = es(t, r), o = $o(t, a), c = s.find((t) => t.agentId === e.id && t.state === "running") || s.find((t) => we(t.role) === we(e.role) && t.state === "running") || null, l = Jo(t.room);
		_.push({
			id: String(e.id),
			role: we(e.role),
			name: V(e.role),
			accent: Oe(e.role),
			pool: n,
			zone: t.room,
			roomLabel: l?.label || t.room,
			stationId: t.id,
			seat: t.id,
			x: t.x,
			y: t.y,
			home: {
				x: t.x,
				y: t.y
			},
			target: a,
			path: o,
			scale: t.scale,
			layer: t.layer,
			desk: t.desk,
			state: r,
			stateLabel: ns[r],
			dimmed: !!(i && i !== t.room),
			jobId: c?.id || null,
			task: c?.task ? String(c.task).slice(0, 80) : "",
			lockMissing: n === "jenova",
			hasPortrait: Ct.includes(n),
			connection: p
		});
	}
	return {
		width: Uo,
		height: 560,
		zones: g,
		agents: _,
		focus: g.find((e) => e.id === i) || null,
		empty: _.length === 0,
		missing: o.length === 0 ? "Kein Agent im Status. Die Buehne bleibt leer." : "",
		counts: ts.reduce((e, t) => (e[t] = _.filter((e) => e.state === t).length, e), {}),
		signals: {
			connection: p,
			stale: p === "stale",
			reconnecting: p === "reconnecting",
			offline: p === "offline",
			replay: p === "replay",
			truncated: p === "truncated",
			missing: p === "missing",
			routingKeys: Array.isArray(t.keys) ? t.keys.length : 0,
			threads: Array.isArray(n.threads) ? n.threads.length : 0
		}
	};
}
// factory/ui/bureau-views.js
var as = Object.freeze([
	Object.freeze({
		id: "theater",
		label: "Bühne",
		hint: "Szene, Dialog, Fortschritt, Ziehung",
		canvas: !0,
		fx: !0,
		motion: !0,
		icons: !1,
		figure: 1,
		status: !1
	}),
	Object.freeze({
		id: "full",
		label: "Voll",
		hint: "Raum, Plätze, Effekte",
		fx: !0,
		motion: !0,
		icons: !1,
		figure: 1,
		status: !0
	}),
	Object.freeze({
		id: "focus",
		label: "Fokus",
		hint: "Figur und Arbeitsplatz gross",
		fx: !0,
		motion: !0,
		icons: !1,
		figure: 1.08,
		status: !1
	}),
	Object.freeze({
		id: "compact",
		label: "Kompakt",
		hint: "Dichte Liste, kleine Bühne",
		fx: !1,
		motion: !0,
		icons: !1,
		figure: .72,
		status: !0
	}),
	Object.freeze({
		id: "performance",
		label: "Leistung",
		hint: "Keine Effekte, keine Bewegung",
		fx: !1,
		motion: !1,
		icons: !0,
		figure: .62,
		status: !0
	})
]);
function os(e) {
	return as.find((t) => t.id === e) || as[0];
}
// factory/ui/leitstand-hud.js
var ss = "\"Inter\", \"Segoe UI\", system-ui, sans-serif", cs = Object.freeze({
	common: Object.freeze({
		id: "common",
		label: "gewöhnlich",
		color: "#b9b2a4",
		glow: "rgba(185,178,164,0.35)"
	}),
	rare: Object.freeze({
		id: "rare",
		label: "selten",
		color: "#63c7ff",
		glow: "rgba(99,199,255,0.4)"
	}),
	epic: Object.freeze({
		id: "epic",
		label: "episch",
		color: "#c08bff",
		glow: "rgba(192,139,255,0.45)"
	}),
	legend: Object.freeze({
		id: "legend",
		label: "legendär",
		color: "#ffcf5c",
		glow: "rgba(255,207,92,0.5)"
	})
});
function ls(e) {
	let t = Number(e) || 1;
	return t >= 7 ? cs.legend : t >= 5 ? cs.epic : t >= 3 ? cs.rare : cs.common;
}
function us(e, t, n, r, i, a) {
	let o = Math.min(a, r / 2, i / 2);
	e.beginPath(), e.moveTo(t + o, n), e.arcTo(t + r, n, t + r, n + i, o), e.arcTo(t + r, n + i, t, n + i, o), e.arcTo(t, n + i, t, n, o), e.arcTo(t, n, t + r, n, o), e.closePath();
}
function ds(e, t, n) {
	if (e.measureText(t).width <= n) return t;
	let r = t;
	for (; r.length > 1 && e.measureText(`${r}…`).width > n;) r = r.slice(0, -1);
	return `${r.trim()}…`;
}
function fs(e, { width: t, height: n, hud: r }) {
	if (!r) return;
	let i = Math.round(t * .018), a = Math.round(Math.min(46, n * .1)) + i, o = Math.min(Math.round(t * .46), 420), s = Math.round(Math.min(112, n * .17));
	e.save(), us(e, i, a, o, s, 10), e.fillStyle = "rgba(10, 7, 5, 0.72)", e.fill(), e.strokeStyle = "rgba(255, 226, 190, 0.12)", e.lineWidth = 1, e.stroke();
	let c = r.rank || "—", l = r.level || 1;
	e.textBaseline = "top", e.font = `600 ${Math.round(s * .15)}px ${ss}`, e.fillStyle = "rgba(255, 226, 190, 0.6)", e.fillText("GILDE", i + 12, a + 10), e.font = `700 ${Math.round(s * .22)}px ${ss}`, e.fillStyle = "#f6ead6", e.fillText(`Rang ${c}`, i + 12, a + 10 + s * .17), e.font = `600 ${Math.round(s * .15)}px ${ss}`, e.fillStyle = "rgba(255, 226, 190, 0.6)", e.textAlign = "right", e.fillText(`Stufe ${l}`, i + o - 12, a + 10), e.textAlign = "left";
	let u = i + 12, d = a + s * .62, f = o - 24, p = Math.max(8, Math.round(s * .11));
	us(e, u, d, f, p, p / 2), e.fillStyle = "rgba(255, 255, 255, 0.08)", e.fill();
	let m = Math.max(0, Math.min(1, r.xpShown ?? 0));
	if (m > .001) {
		let t = e.createLinearGradient(u, 0, u + f, 0);
		t.addColorStop(0, "#ff9d3d"), t.addColorStop(1, "#ffd75e"), us(e, u, d, Math.max(p, f * m), p, p / 2), e.fillStyle = t, e.fill();
		let n = Date.now() / 2600 % 1 * (f + 80) - 40;
		e.save(), e.beginPath(), us(e, u, d, f, p, p / 2), e.clip();
		let r = e.createLinearGradient(u + n, 0, u + n + 40, 0);
		r.addColorStop(0, "rgba(255,255,255,0)"), r.addColorStop(.5, "rgba(255,255,255,0.28)"), r.addColorStop(1, "rgba(255,255,255,0)"), e.fillStyle = r, e.fillRect(u, d, f, p), e.restore();
	}
	e.font = `500 ${Math.round(s * .14)}px ${ss}`, e.fillStyle = "rgba(248, 240, 228, 0.78)";
	let h = `${r.xp ?? 0} / ${r.xpMax ?? 0} EP`, g = `Team ${r.teamSize ?? 0}/${r.teamTarget ?? 0}`;
	e.fillText(h, u, d + p + 6), e.measureText(h).width + e.measureText(g).width + 16 < f && (e.textAlign = "right", e.fillText(g, u + f, d + p + 6), e.textAlign = "left"), e.restore();
}
function ps(e, { width: t, height: n, gacha: r, images: i = {} }) {
	let a = r?.card;
	if (!a) return;
	let o = a.rarity || cs.common, s = Math.min(1, Math.max(0, (r.ageMs || 0) / (r.durationMs || 900))), c = 1 - (1 - s) ** 3, l = r.phase === "reveal" ? Math.min(1, s * 1.6) : 0, u = Math.min(t * .42, 260), d = u * 1.42, f = t / 2, p = n * .44, m = Math.abs(Math.cos(Math.PI * (1 - l)));
	e.save(), e.globalAlpha = .86 * Math.min(1, (r.ageMs || 0) / 160), e.fillStyle = "rgba(4, 3, 2, 0.72)", e.fillRect(0, 0, t, n), e.globalAlpha = 1, e.translate(f, p - (1 - c) * 40), e.scale(Math.max(.02, m), 1), us(e, -u / 2, -d / 2, u, d, 14);
	let h = e.createLinearGradient(0, -d / 2, 0, d / 2);
	h.addColorStop(0, "rgba(26, 18, 13, 0.98)"), h.addColorStop(1, "rgba(10, 7, 5, 0.99)"), e.fillStyle = h, e.fill(), e.lineWidth = 2, e.strokeStyle = o.color, e.shadowColor = o.glow, e.shadowBlur = 28, e.stroke(), e.shadowBlur = 0, e.textAlign = "center", e.textBaseline = "top", e.font = `700 ${Math.round(u * .075)}px ${ss}`, e.fillStyle = o.color, e.fillText(o.label.toUpperCase(), 0, -d / 2 + 13);
	let g = i.gachaFace, _ = u * .62, v = d * .44, y = -d / 2 + d * .13;
	if (e.save(), us(e, -_ / 2, y, _, v, 10), e.clip(), e.fillStyle = "rgba(255,226,190,0.05)", e.fillRect(-_ / 2, y, _, v), g && g.complete !== !1 && g.width) {
		let t = Math.max(_ / g.width, v / g.height), n = g.width * t, r = g.height * t;
		e.drawImage(g, -n / 2, y + (v - r) / 2, n, r);
		let i = e.createLinearGradient(0, y + v * .7, 0, y + v);
		i.addColorStop(0, "rgba(12,8,6,0)"), i.addColorStop(1, "rgba(12,8,6,0.96)"), e.fillStyle = i, e.fillRect(-_ / 2, y + v * .7, _, v * .3);
	}
	e.restore(), e.strokeStyle = "rgba(255,226,190,0.16)", e.lineWidth = 1, us(e, -_ / 2, y, _, v, 10), e.stroke(), e.font = `500 ${Math.round(u * .055)}px ${ss}`, e.fillStyle = "rgba(255,226,190,0.58)", e.fillText("Rolle", 0, y + v + 14), e.font = `700 ${Math.round(u * .105)}px ${ss}`, e.fillStyle = "#f8efe0", e.fillText(ds(e, String(a.roleLabel || a.role || ""), u * .84), 0, y + v + 34), e.font = `600 ${Math.round(u * .088)}px ${ss}`, e.fillStyle = o.color, e.fillText(ds(e, String(a.name || ""), u * .84), 0, y + v + 62), e.font = `500 ${Math.round(u * .062)}px ${ss}`, e.fillStyle = "rgba(248,240,228,0.72)", e.fillText(`Stufe ${a.level || 1}`, 0, y + v + 92), e.fillStyle = "rgba(248,240,228,0.5)", e.font = `500 ${Math.round(u * .05)}px ${ss}`, e.fillText(ds(e, String(a.note || ""), u * .86), 0, d / 2 - Math.round(u * .09)), e.textAlign = "left", e.restore();
}
// factory/ui/leitstand-scene.js
var ms = Math.PI * 2, hs = "\"Inter\", \"Segoe UI\", system-ui, sans-serif", gs = "\"Spectral\", \"Iowan Old Style\", Georgia, serif";
function _s(e, t, n, r = 4) {
	let i = String(t || "").split(/\s+/).filter(Boolean), a = [], o = "";
	for (let t of i) {
		let i = o ? `${o} ${t}` : t;
		if (e.measureText(i).width <= n || !o) o = i;
		else if (a.push(o), o = t, a.length === r) break;
	}
	if (o && a.length < r && a.push(o), a.length === r) {
		let i = a[r - 1];
		if (i && vs(t).length > a.join(" ").length) {
			let t = i;
			for (; t.length > 1 && e.measureText(`${t}…`).width > n;) t = t.slice(0, -1);
			a[r - 1] = `${t}…`;
		}
	}
	return a;
}
function vs(e) {
	return String(e || "").split(/\s+/).filter(Boolean).join(" ");
}
function ys(e, { width: t, height: n, dialogue: r }) {
	if (!r || !r.text) return;
	let i = Math.round(t * .028), a = Math.max(104, Math.round(n * .235)), o = i, s = n - a - i, c = t - i * 2, l = r.accent || "#ffcf5c";
	e.save();
	let u = Math.min(1, Math.max(0, (r.ageMs || 0) / 220));
	e.globalAlpha = u;
	let d = e.createLinearGradient(0, s, 0, s + a);
	d.addColorStop(0, "rgba(12, 9, 7, 0.82)"), d.addColorStop(1, "rgba(6, 4, 3, 0.94)"), us(e, o, s, c, a, Math.round(a * .06)), e.fillStyle = d, e.fill(), e.lineWidth = 1, e.strokeStyle = "rgba(255, 226, 190, 0.16)", e.stroke();
	let f = Math.round(a * .26);
	e.font = `600 ${Math.round(f * .5)}px ${hs}`;
	let p = Math.min(c * .62, Math.max(c * .24, e.measureText(r.name || "").width + 104));
	e.save(), us(e, o + i * .5, s - f * .55, p, f, f * .35), e.fillStyle = "rgba(18, 12, 9, 0.96)", e.fill(), e.strokeStyle = l, e.globalAlpha = u * .75, e.stroke(), e.globalAlpha = u, e.fillStyle = l, e.textBaseline = "middle", e.fillText(String(r.name || "Konsole"), o + i * .5 + f * .4, s - f * .55 + f / 2), r.level && (e.font = `600 ${Math.round(f * .38)}px ${hs}`, e.fillStyle = "rgba(255, 226, 190, 0.62)", e.textAlign = "right", e.fillText(`Lv ${r.level}`, o + i * .5 + p - f * .4, s - f * .55 + f / 2), e.textAlign = "left"), e.restore();
	let m = Math.max(13, Math.round(a * .155));
	e.font = `400 ${m}px ${gs}`, e.fillStyle = "rgba(248, 240, 228, 0.94)", e.textBaseline = "top";
	let h = _s(e, String(r.text).slice(0, Math.max(0, Math.floor(r.revealed || 0))), c - i * 2.2, 3), g = Math.round(m * 1.42);
	if (h.forEach((t, n) => e.fillText(t, o + i * 1.1, s + i * .95 + n * g)), r.done) {
		let t = Math.sin(Date.now() / 380) * 2;
		e.fillStyle = l, e.globalAlpha = u * .8;
		let n = o + c - i * 1.4, r = s + a - i * .9 + t;
		e.beginPath(), e.moveTo(n - 5, r - 3), e.lineTo(n + 5, r - 3), e.lineTo(n, r + 5), e.closePath(), e.fill();
	}
	e.restore();
}
function bs(e = [], t = 800, n = 450, r = n * .62) {
	let i = [...e];
	if (!i.length) return [];
	let a = i.find((e) => e.speaking) || null, o = t < 500 ? 3 : t < 620 ? 4 : 5, s = i.slice(0, o);
	a && !s.includes(a) && (s = [a, ...s.slice(0, o - 1)]), s.sort((e, t) => (e.x || 0) - (t.x || 0));
	let c = t * .86 / Math.max(1, s.length), l = Math.min(n * .36, c / .66);
	return s.map((e, i) => {
		let a = Math.max(.55, Math.min(1, (e.y || 300) / 560)), o = l * (.86 + a * .18) * (e.scale || 1), s = n * .44 + o * .44 + (a - .55) * n * .06;
		return {
			...e,
			x: t * .07 + c * (i + .5),
			y: Math.min(s, r),
			height: o,
			showPlate: !!e.speaking
		};
	});
}
function xs(e, t, n, r) {
	let i = t.x, a = t.y, o = t.height || Math.max(96, r * .34) * (t.scale || 1), s = t.speaking, c = t.dimmed && !s, l = Math.sin(Date.now() / 900 + (t.phase || 0)) * (s ? 2.2 : 1.1);
	e.save(), e.globalAlpha = c ? .55 : 1, e.save();
	let u = o * .24, d = e.createRadialGradient(i, a, 0, i, a, u);
	d.addColorStop(0, "rgba(0,0,0,0.5)"), d.addColorStop(1, "rgba(0,0,0,0)"), e.fillStyle = d, e.beginPath(), e.ellipse(i, a, u, u * .36, 0, 0, ms), e.fill(), e.restore();
	let f = t.image, p = o, m = f ? Math.min(o * (f.width / Math.max(1, f.height)), o * .92) : o * .62, h = a - p + l;
	if (f) {
		if (s) {
			let t = m * .85, n = e.createRadialGradient(i, h + p * .5, t * .15, i, h + p * .5, t);
			n.addColorStop(0, "rgba(255, 196, 120, 0.30)"), n.addColorStop(.6, "rgba(255, 160, 80, 0.12)"), n.addColorStop(1, "rgba(255, 160, 80, 0)"), e.fillStyle = n, e.fillRect(i - t, h - t * .2, t * 2, p + t * .4);
		}
		e.drawImage(f, i - m / 2, h, m, p);
		let t = p * .18, n = e.createLinearGradient(0, h + p - t, 0, h + p);
		n.addColorStop(0, "rgba(7,5,4,0)"), n.addColorStop(1, "rgba(7,5,4,0.94)"), e.fillStyle = n, e.fillRect(i - m * .62, h + p - t, m * 1.24, t);
	} else e.save(), e.fillStyle = "rgba(24, 17, 12, 0.92)", us(e, i - m / 2, h, m, p, m * .28), e.fill(), e.strokeStyle = t.accent || "rgba(255,226,190,0.5)", e.lineWidth = 2, e.stroke(), e.fillStyle = "rgba(255,226,190,0.7)", e.font = `700 ${Math.round(m * .42)}px ${hs}`, e.textAlign = "center", e.textBaseline = "middle", e.fillText(String(t.initial || "?").slice(0, 1).toUpperCase(), i, h + p * .45), e.textAlign = "left", e.restore();
	if (!t.showPlate) {
		e.restore();
		return;
	}
	let g = a + 6;
	e.font = `600 ${Math.max(10, Math.round(o * .11))}px ${hs}`;
	let _ = String(t.name || t.role || ""), v = n * .24;
	for (; _.length > 2 && e.measureText(_ + "…").width > v;) _ = _.slice(0, -1);
	_ !== String(t.name || "") && (_ += "…");
	let y = e.measureText(_).width + (t.level ? 46 : 28);
	us(e, i - y / 2, g, y, Math.max(16, o * .15), 4), e.fillStyle = s ? "rgba(28, 18, 12, 0.95)" : "rgba(14, 10, 8, 0.82)", e.fill(), e.strokeStyle = s ? t.accent || "#ffcf5c" : "rgba(255,226,190,0.18)", e.lineWidth = 1, e.stroke(), e.fillStyle = s ? "#f8efe0" : "rgba(248,240,228,0.72)", e.textBaseline = "middle", e.textAlign = "center", e.fillText(_, i + 2, g + Math.max(16, o * .15) / 2), t.level && (e.font = `600 ${Math.max(8, Math.round(o * .085))}px ${hs}`, e.fillStyle = t.accent || "#ffcf5c", e.fillText(`Lv ${t.level}`, i, g + Math.max(16, o * .15) + 8)), e.textAlign = "left", e.restore();
}
function Ss(e, { width: t, height: n, particles: r, time: i }) {
	if (r?.length) {
		e.save();
		for (let a of r) {
			let r = Math.sin(i / 2400 + a.phase) * 12, o = a.x * t + r, s = ((a.y - i / 1e3 * a.speed) % 1 + 1) % 1 * n;
			e.globalAlpha = a.alpha * (.35 + .65 * Math.abs(Math.sin(i / 1600 + a.phase))), e.fillStyle = a.color, e.beginPath(), e.arc(o, s, a.r, 0, ms), e.fill();
		}
		e.restore();
	}
}
function Cs(e, t) {
	let { width: n, height: r, time: i = 0, images: a = {}, scene: o = null, dialogue: s = null, hud: c = null, gacha: l = null, particles: u = [], shake: d = 0, mood: f = "warm" } = t;
	if (!e || !n || !r) return;
	e.setTransform(1, 0, 0, 1, 0, 0), e.clearRect(0, 0, n, r);
	let p = d > 0 ? (Math.random() - .5) * d * 14 : 0;
	e.save(), e.translate(p, Math.random() * d * 6 * .3);
	let m = a.room;
	if (m && m.complete !== !1) {
		let t = Math.max(n / m.width, r / m.height), i = m.width * t, a = m.height * t;
		e.drawImage(m, (n - i) / 2, (r - a) / 2, i, a);
	} else {
		let t = e.createLinearGradient(0, 0, 0, r);
		t.addColorStop(0, f === "storm" ? "#141a1f" : "#221710"), t.addColorStop(1, "#060403"), e.fillStyle = t, e.fillRect(0, 0, n, r);
	}
	let h = e.createRadialGradient(n * .5, r * .34, 0, n * .5, r * .34, n * .72);
	h.addColorStop(0, f === "storm" ? "rgba(120,160,200,0.10)" : "rgba(255,186,110,0.14)"), h.addColorStop(1, "rgba(0,0,0,0)"), e.fillStyle = h, e.fillRect(0, 0, n, r);
	let g = e.createRadialGradient(n * .5, r * .5, r * .25, n * .5, r * .5, r * .95);
	g.addColorStop(0, "rgba(0,0,0,0)"), g.addColorStop(1, "rgba(0,0,0,0.62)"), e.fillStyle = g, e.fillRect(0, 0, n, r), Ss(e, {
		width: n,
		height: r,
		particles: u,
		time: i
	});
	let _ = r - Math.max(104, Math.round(r * .235)) - Math.round(n * .028) - 22, v = [...bs(o?.figures || [], n, r, _)].sort((e, t) => Number(e.speaking) - Number(t.speaking));
	for (let t of v) xs(e, {
		...t,
		image: a.faces?.[t.id] || null
	}, n, r);
	e.restore(), fs(e, {
		width: n,
		height: r,
		hud: c
	}), ys(e, {
		width: n,
		height: r,
		dialogue: s
	}), ps(e, {
		width: n,
		height: r,
		gacha: l,
		images: a
	});
}
// factory/web/ui/stage/LeitstandStage.jsx
var ws = 1.5, Ts = 28, Es = 2600, Ds = /^job\.(failed|cancelled|outcome_error)$/;
function Os(e, t) {
	let n = (0, _.useRef)(/* @__PURE__ */ new Map()), [r, i] = (0, _.useState)(0), a = (0, _.useMemo)(() => {
		let n = [{
			key: "room",
			src: ro(t)
		}];
		for (let t of e?.agents || []) {
			let e = Dt(t.role, t.pool, t.pool === "jenova" ? "portrait" : "auto");
			e.face && n.push({
				key: t.id,
				src: e.face
			});
		}
		return n;
	}, [e?.agents, t]);
	return (0, _.useEffect)(() => {
		let e = !0, t = 0;
		for (let r of a) {
			let a = n.current.get(r.key);
			if (a && a.src.endsWith(r.src)) continue;
			t += 1;
			let o = new Image();
			o.decoding = "async", o.src = r.src, o.onload = () => {
				e && (--t, t <= 0 && i((e) => e + 1));
			}, o.onerror = () => {
				e && --t;
			}, n.current.set(r.key, o);
		}
		return () => {
			e = !1;
		};
	}, [a]), {
		cache: n.current,
		version: r
	};
}
function ks({ store: e, scene: t, situation: n, onOpenAgent: r, reducedMotion: i = !1, now: a }) {
	let o = (0, _.useRef)(null), s = (0, _.useRef)(null), c = H(e, (e) => e.guild), l = H(e, (e) => e.progression), u = H(e, (e) => e.board), d = H(e, (e) => e.recentEvents), f = H(e, (e) => e.idleDialog), { cache: p, version: m } = Os(t, n);
	(0, _.useRef)({});
	let h = (0, _.useRef)([]), g = (0, _.useRef)(/* @__PURE__ */ new Set()), v = (0, _.useRef)(null), y = (0, _.useRef)({ xpShown: 0 }), b = (0, _.useRef)(0), x = (0, _.useRef)(null), S = (0, _.useRef)(null), C = (0, _.useRef)(""), [w, T] = (0, _.useState)(!1), E = (0, _.useMemo)(() => {
		let e = l?.swarm || {}, t = Array.isArray(l?.calibration?.thresholds) ? l.calibration.thresholds : [], n = Number(e.totalXp) || 0, r = t.length ? Math.max(1, t.filter((e) => n >= Number(e)).length) : 1, i = t.length ? Number(t[Math.min(t.length - 1, r)] || 0) : 0;
		return {
			rank: r,
			level: Number(e.avgLevel) || 1,
			xp: n,
			xpMax: i || Number(e.totalXp) || 0,
			teamSize: Number(c?.teamSize) || 0,
			teamTarget: Number(c?.target) || 0
		};
	}, [l, c]), D = (0, _.useMemo)(() => Ia({
		board: u,
		recentEvents: d,
		guild: c,
		idleDialog: f,
		now: a
	}), [
		u,
		d,
		c,
		f,
		a
	]);
	(0, _.useEffect)(() => {
		for (let e of D || []) g.current.has(e.id) || (g.current.add(e.id), h.current.push(e));
		if (g.current.size > 120) {
			let e = [...D || []].map((e) => e.id);
			g.current = new Set(e);
		}
	}, [D]), (0, _.useEffect)(() => {
		let e = (d || []).at(-1);
		if (!e || !Ds.test(String(e.type || ""))) return;
		let t = String(e.id || e.type);
		t !== C.current && (C.current = t, i || (b.current = 1));
	}, [d, i]);
	let O = (0, _.useMemo)(() => {
		let e = /* @__PURE__ */ new Map();
		for (let t of [...c?.team || [], ...c?.identities || []]) t?.role && t?.name && e.set(String(t.role).toLowerCase(), t.name);
		return e;
	}, [c]), k = (0, _.useMemo)(() => {
		let e = [...t?.agents || []], n = v.current;
		return e.map((e, t) => {
			let r = Number(l?.roles?.[e.role]?.level) || Number(l?.agents?.[e.id]?.level) || 1;
			return {
				id: e.id,
				role: e.role,
				name: O.get(String(e.role || "").toLowerCase()) || e.name || V(e.role),
				x: e.x,
				y: e.y,
				scale: e.scale || 1,
				accent: e.accent || "#ffcf5c",
				level: r,
				phase: t * .9,
				dimmed: !!e.dimmed || e.state === "idle",
				speaking: n ? n.id === e.id : !1,
				state: e.state
			};
		});
	}, [
		t?.agents,
		l,
		O
	]);
	(0, _.useEffect)(() => {
		let e = o.current;
		if (!e) return;
		let t = e.getContext("2d", { alpha: !1 }), r = 0, a = performance.now(), s = () => {
			let t = e.getBoundingClientRect(), n = Math.min(ws, window.devicePixelRatio || 1), r = Math.max(1, Math.round(t.width * n)), i = Math.max(1, Math.round(t.height * n));
			return (e.width !== r || e.height !== i) && (e.width = r, e.height = i), {
				width: r,
				height: i,
				cssW: t.width,
				cssH: t.height
			};
		}, c = (e) => {
			let o = Math.min(64, e - a);
			a = e;
			let { width: u, height: d } = s();
			if (!v.current) {
				let t = h.current.shift() || null;
				t && (v.current = {
					id: t.id,
					name: t.speaker || O.get(String(t.role || "").toLowerCase()) || t.castName || V(t.role) || "Konsole",
					role: t.role || "",
					accent: t.accent || "#ffcf5c",
					level: Number(t.level) || Number(l?.roles?.[t.role]?.level) || 1,
					text: String(t.text || ""),
					revealed: 0,
					startedAt: e,
					ageMs: 0,
					done: !1,
					holdMs: Math.max(1600, Sa(String(t.text || "")))
				});
			}
			let f = v.current;
			f && (f.ageMs = e - f.startedAt, f.revealed < f.text.length ? f.revealed = Math.min(f.text.length, f.revealed + o / Ts) : (f.done = !0, f.ageMs > f.holdMs + 1200 && (v.current = null)));
			let m = f?.role || "";
			for (let e of k) e.speaking = !!m && e.role === m, e.speaking && f?.name && (e.name = f.name);
			let g = E.xpMax > 0 ? Math.min(1, E.xp / E.xpMax) : 0;
			y.current.xpShown += (g - y.current.xpShown) * Math.min(1, o / 240), S.current ||= Array.from({ length: 26 }, (e, t) => ({
				x: Math.random(),
				y: Math.random(),
				r: .6 + Math.random() * 1.7,
				speed: .004 + Math.random() * .012,
				phase: t * .7,
				alpha: .12 + Math.random() * .22,
				color: t % 5 == 0 ? "rgba(255,190,110,0.8)" : "rgba(255,232,200,0.55)"
			})), b.current > 0 && (b.current = Math.max(0, b.current - o / 420));
			let _ = x.current;
			_ && (_.ageMs = e - _.startedAt, _.ageMs > _.durationMs && (x.current = null)), Cs(t, {
				width: u,
				height: d,
				time: i ? 0 : e,
				images: {
					room: p.get("room"),
					faces: Object.fromEntries(k.map((e) => [e.id, p.get(e.id)])),
					gachaFace: x.current?.card?.face || null
				},
				scene: {
					figures: k,
					width: 1060,
					height: 560
				},
				dialogue: f ? {
					...f,
					accent: f.accent
				} : null,
				hud: {
					...E,
					xpShown: y.current.xpShown
				},
				gacha: _ ? { ..._ } : null,
				particles: i ? [] : S.current,
				shake: b.current,
				mood: n === "storm" ? "storm" : "warm"
			}), r = requestAnimationFrame(c);
		};
		return r = requestAnimationFrame(c), () => cancelAnimationFrame(r);
	}, [
		k,
		E,
		p,
		n,
		i,
		l,
		m
	]);
	let A = () => {
		let e = v.current;
		e && (e.done ? v.current = null : (e.revealed = e.text.length, e.done = !0, e.holdMs = 900));
	};
	return /* @__PURE__ */ (0, U.jsx)("section", {
		className: "leitstand-stage",
		"aria-label": "Leitstand: Bühne mit Figuren, Dialog und Fortschritt",
		children: /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "leitstand-viewport",
			ref: s,
			children: [/* @__PURE__ */ (0, U.jsx)("canvas", {
				ref: o,
				className: "leitstand-canvas",
				onClick: (e) => {
					let t = o.current;
					if (!t) return;
					if (x.current) {
						x.current = null;
						return;
					}
					let n = t.getBoundingClientRect(), i = (e.clientX - n.left) / n.width, a = (e.clientY - n.top) / n.height, s = null;
					for (let e of k) {
						let t = e.x / 1060, n = e.y / 560, r = Math.hypot(t - i, n - a);
						r < .09 && (!s || r < s.dist) && (s = {
							figure: e,
							dist: r
						});
					}
					s ? r?.(s.figure.id) : A();
				},
				"data-testid": "leitstand-canvas"
			}), /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "leitstand-actions",
				children: [/* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "leitstand-pull",
					onClick: async () => {
						if (w) return;
						let t = Array.isArray(c?.identities) ? c.identities : [];
						if (!t.length) {
							e.showToast?.("Kein Gildensitz vorhanden — Ziehung braucht echte Sitze.");
							return;
						}
						T(!0);
						let n = t[Math.floor(Math.random() * t.length)];
						try {
							let t = await fetch("/api/agents", {
								method: "POST",
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify({
									role: n.role,
									owner: "main",
									parallel: !0
								})
							}), r = await t.json();
							if (!t.ok) throw Error(r?.error || `HTTP ${t.status}`);
							let i = Number(l?.roles?.[n.role]?.level) || 1, a = Dt(n.role), o = a.face ? new Image() : null;
							o && (o.src = a.face), x.current = {
								phase: "reveal",
								durationMs: Es,
								startedAt: performance.now(),
								ageMs: 0,
								card: {
									face: o,
									role: n.role,
									roleLabel: n.roleLabel || n.role,
									name: n.name || V(n.role) || n.role,
									level: i,
									rarity: ls(i),
									note: r?.id ? `im Team · ${r.id}` : "im Team"
								}
							}, e.refreshAll?.().catch?.(() => {});
						} catch (t) {
							e.showToast?.("Ziehung fehlgeschlagen: " + (t?.message || "unbekannt"));
						} finally {
							T(!1);
						}
					},
					disabled: w,
					children: w ? "zieht …" : "Ziehen"
				}), /* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "leitstand-next",
					onClick: A,
					children: "Weiter"
				})]
			})]
		})
	});
}
// factory/ui/bureau-steps.js
function As(e = [], t) {
	for (let n = e.length - 1; n >= 0; --n) {
		let r = e[n];
		if (r.agentId === t.id || r.role === t.role || r.targetKey === t.id) {
			if (r.stepType === "bureau_walk") return "is-step-walk";
			if (r.stepType === "bureau_talk") return "is-step-talk";
			if (r.stepType === "bureau_cheer") return "is-step-cheer";
			if (String(r.eventClass || "").startsWith("skill.")) return "is-step-skill";
		}
	}
	return "";
}
// factory/web/ui/agent/AgentSprite.jsx
function js({ role: e, pool: t, state: n = "idle", alt: r = "", forceIcon: i = !1, silhouette: a = !1 }) {
	let o = (0, _.useMemo)(() => wt(t), [t]), [s, c] = (0, _.useState)(!1);
	return (0, _.useEffect)(() => {
		c(!1);
	}, [o]), s && a && !i ? /* @__PURE__ */ (0, U.jsx)("span", {
		className: "bureau-silhouette",
		"data-role": e,
		"aria-hidden": "true"
	}) : i || !o || s ? /* @__PURE__ */ (0, U.jsx)("span", {
		className: "bureau-icon-figure",
		"data-role": e,
		children: /* @__PURE__ */ (0, U.jsx)(ko, {
			role: e,
			state: n,
			title: r || void 0
		})
	}) : /* @__PURE__ */ (0, U.jsx)("img", {
		className: "bureau-sprite is-bust",
		"data-state": n,
		src: o,
		alt: r,
		draggable: "false",
		decoding: "async",
		onError: () => c(!0)
	});
}
// factory/ui/bureau-canvas.js
var Ms = .59;
function Ns(e, t, n, r, i, a) {
	e.beginPath(), e.ellipse(t, n, r, i, 0, 0, Math.PI * 2), e.fillStyle = a, e.fill();
}
function Ps(e, { width: t, height: n, scene: r, positions: i = {}, time: a = 0 }) {
	if (!e || !t || !n) return;
	e.clearRect(0, 0, t, n);
	let o = n * Ms, s = n - o, c = r?.width || 1060, l = r?.height || 560, u = e.createLinearGradient(0, o, 0, n);
	u.addColorStop(0, "#1d130d"), u.addColorStop(.45, "#130c08"), u.addColorStop(1, "#070402"), e.fillStyle = u, e.fillRect(0, o, t, s);
	let d = t * .5, f = n * .56;
	e.save(), e.strokeStyle = "rgba(255, 226, 190, 0.055)", e.lineWidth = Math.max(1, t / 1400);
	for (let r = -8; r <= 8; r += 1) {
		let i = d + r * t * .11;
		e.beginPath(), e.moveTo(d, f), e.lineTo(i, n), e.stroke();
	}
	for (let n = 1; n <= 7; n += 1) {
		let r = n / 7, i = o + r * r * s;
		e.beginPath(), e.moveTo(0, i), e.lineTo(t, i), e.stroke();
	}
	e.restore(), e.save(), e.globalCompositeOperation = "lighter";
	for (let i of r?.zones || []) {
		let r = (i.x + i.w / 2) / c * t, a = (i.y + i.h * .82) / l * n, o = i.w / c * t * .52, s = Math.max(18, i.h / l * n * .22), u = i.kind === "wall" ? "rgba(90, 190, 255, 0.10)" : i.kind === "lounge" ? "rgba(255, 120, 120, 0.09)" : "rgba(255, 172, 96, 0.10)", d = e.createRadialGradient(r, a, 0, r, a, Math.max(o, s));
		d.addColorStop(0, u), d.addColorStop(1, "rgba(0,0,0,0)"), e.fillStyle = d, e.beginPath(), e.ellipse(r, a, o, s, 0, 0, Math.PI * 2), e.fill();
	}
	e.restore();
	let p = (r?.zones || []).find((e) => e.id === "social");
	if (p) {
		let r = (p.x + p.w / 2) / c * t, i = (p.y + p.h * .78) / l * n;
		Ns(e, r, i, p.w / c * t * .46, p.h / l * n * .3, "rgba(92, 32, 30, 0.28)"), e.strokeStyle = "rgba(255, 170, 120, 0.08)", e.lineWidth = 1, e.beginPath(), e.ellipse(r, i, p.w / c * t * .46, p.h / l * n * .3, 0, 0, Math.PI * 2), e.stroke();
	}
	for (let a of r?.agents || []) {
		let r = i?.[a.id] || a, o = r.x / c * t, s = r.y / l * n, u = Math.max(10, (a.desk ? a.desk.w : 70) / c * t * .34);
		Ns(e, o, s, u, Math.max(3, u * .22), "rgba(0, 0, 0, 0.38)");
	}
	let m = .5 + .5 * Math.sin(a / 4200);
	e.save(), e.globalCompositeOperation = "lighter";
	let h = e.createRadialGradient(t * .5, o, 0, t * .5, o, t * .55);
	h.addColorStop(0, `rgba(255, 170, 90, ${.035 + m * .02})`), h.addColorStop(1, "rgba(0,0,0,0)"), e.fillStyle = h, e.fillRect(0, o, t, s), e.restore();
}
// factory/web/ui/stage/BureauCanvas.jsx
function Fs({ scene: e, variant: t, positions: n = {}, animated: r = !0 }) {
	let i = (0, _.useRef)(null), a = (0, _.useRef)(e), o = (0, _.useRef)(n);
	return a.current = e, o.current = n, (0, _.useEffect)(() => {
		let e = i.current;
		if (!e) return;
		let t = 0, n = (t = 0) => {
			let n = e.getBoundingClientRect(), r = Math.min(2, window.devicePixelRatio || 1), i = Math.max(1, Math.round(n.width * r)), s = Math.max(1, Math.round(n.height * r));
			(e.width !== i || e.height !== s) && (e.width = i, e.height = s);
			let c = e.getContext("2d");
			c && (c.setTransform(1, 0, 0, 1, 0, 0), Ps(c, {
				width: i,
				height: s,
				scene: a.current,
				positions: o.current,
				time: t
			}));
		}, s = (e) => {
			n(e), r && (t = requestAnimationFrame(s));
		};
		n(0), r && (t = requestAnimationFrame(s));
		let c = new ResizeObserver(() => n(performance.now()));
		return c.observe(e), () => {
			cancelAnimationFrame(t), c.disconnect();
		};
	}, [r, e]), /* @__PURE__ */ (0, U.jsx)("canvas", {
		ref: i,
		className: "bureau-canvas",
		"aria-hidden": "true"
	});
}
// factory/ui/bureau-webgl.js
var Is = "\nattribute vec2 a_pos;\nvoid main() { gl_Position = vec4(a_pos, 0.0, 1.0); }\n", Ls = "\nprecision mediump float;\nuniform vec2 u_res;\nuniform float u_time;\nuniform float u_intensity;\n\nfloat hash(float n) { return fract(sin(n) * 43758.5453123); }\n\nvoid main() {\n  vec2 uv = gl_FragCoord.xy / u_res;\n  float rain = 0.0;\n  for (int i = 0; i < 3; i++) {\n    float fi = float(i);\n    float column = fract(uv.x * (14.0 + fi * 5.0) + fi * 0.37);\n    float speed = 0.10 + fi * 0.035;\n    float y = fract(uv.y + u_time * speed + hash(fi * 7.0));\n    float streak = smoothstep(0.982, 1.0, column) * smoothstep(0.0, 0.18, y) * (1.0 - smoothstep(0.0, 0.55, y));\n    rain += streak * (0.5 + 0.5 * hash(floor(uv.x * 40.0) + fi));\n  }\n  float fog = smoothstep(0.55, 1.0, uv.y) * 0.055;\n  float vignette = (1.0 - smoothstep(0.35, 0.95, distance(uv, vec2(0.5, 0.45)))) * 0.10;\n  vec3 color = mix(vec3(0.55, 0.72, 0.92), vec3(0.85, 0.9, 1.0), rain);\n  float alpha = (rain * 0.16 + fog + vignette) * u_intensity;\n  gl_FragColor = vec4(color, alpha);\n}\n";
function Rs(e) {
	if (!e) return null;
	let t = e.getContext("webgl", {
		alpha: !0,
		antialias: !1,
		premultipliedAlpha: !1
	});
	if (!t) return null;
	let n = (e, n) => {
		let r = t.createShader(e);
		return t.shaderSource(r, n), t.compileShader(r), t.getShaderParameter(r, t.COMPILE_STATUS) ? r : (t.deleteShader(r), null);
	}, r = n(t.VERTEX_SHADER, Is), i = n(t.FRAGMENT_SHADER, Ls);
	if (!r || !i) return null;
	let a = t.createProgram();
	if (t.attachShader(a, r), t.attachShader(a, i), t.linkProgram(a), !t.getProgramParameter(a, t.LINK_STATUS)) return null;
	t.useProgram(a);
	let o = t.createBuffer();
	t.bindBuffer(t.ARRAY_BUFFER, o), t.bufferData(t.ARRAY_BUFFER, new Float32Array([
		-1,
		-1,
		1,
		-1,
		-1,
		1,
		1,
		1
	]), t.STATIC_DRAW);
	let s = t.getAttribLocation(a, "a_pos");
	t.enableVertexAttribArray(s), t.vertexAttribPointer(s, 2, t.FLOAT, !1, 0, 0);
	let c = t.getUniformLocation(a, "u_res"), l = t.getUniformLocation(a, "u_time"), u = t.getUniformLocation(a, "u_intensity");
	return t.enable(t.BLEND), t.blendFunc(t.SRC_ALPHA, t.ONE_MINUS_SRC_ALPHA), t.clearColor(0, 0, 0, 0), {
		resize(n, r) {
			let i = Math.min(2, window.devicePixelRatio || 1), a = Math.max(1, Math.round(n * i)), o = Math.max(1, Math.round(r * i));
			(e.width !== a || e.height !== o) && (e.width = a, e.height = o), t.viewport(0, 0, a, o), t.uniform2f(c, a, o);
		},
		render(e, n = 1) {
			t.clear(t.COLOR_BUFFER_BIT), t.uniform1f(l, e / 1e3), t.uniform1f(u, n), t.drawArrays(t.TRIANGLE_STRIP, 0, 4);
		},
		dispose() {
			t.deleteBuffer(o), t.deleteProgram(a), t.deleteShader(r), t.deleteShader(i);
		}
	};
}
// factory/web/ui/stage/BureauWebGL.jsx
function zs({ enabled: e = !0, intensity: t = 1 }) {
	let n = (0, _.useRef)(null);
	return (0, _.useEffect)(() => {
		if (!e) return;
		let r = n.current, i = Rs(r);
		if (!i) return;
		let a = 0, o = !0, s = () => {
			let e = r.getBoundingClientRect();
			i.resize(e.width, e.height);
		};
		s();
		let c = new ResizeObserver(s);
		c.observe(r);
		let l = (e) => {
			o && (i.render(e, t), a = requestAnimationFrame(l));
		};
		return a = requestAnimationFrame(l), () => {
			o = !1, cancelAnimationFrame(a), c.disconnect(), i.dispose();
		};
	}, [e, t]), e ? /* @__PURE__ */ (0, U.jsx)("canvas", {
		ref: n,
		className: "bureau-webgl",
		"aria-hidden": "true"
	}) : null;
}
// factory/web/ui/stage/BureauStage.jsx
var Bs = (e) => `${(e / 10.6).toFixed(2)}%`, Vs = (e) => `${(e / 5.6).toFixed(2)}%`;
function Hs({ agents: e, rooms: t }) {
	let n = e.filter((e) => e.layer === "back");
	return n.length ? t.map((e) => {
		let t = n.filter((t) => t.zone === e.id);
		if (!t.length) return null;
		let r = t.every((e) => e.dimmed);
		return /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "bureau-longdesk is-segment" + (r ? " is-dim" : ""),
			style: {
				left: Bs(e.x + 3),
				width: Bs(e.w - 6),
				zIndex: 500
			},
			"aria-hidden": "true",
			children: [
				/* @__PURE__ */ (0, U.jsx)("span", { className: "bureau-longdesk-top" }),
				/* @__PURE__ */ (0, U.jsx)("span", { className: "bureau-longdesk-front" }),
				t.map((t) => /* @__PURE__ */ (0, U.jsx)("img", {
					className: "bureau-longdesk-monitor",
					src: oo("monitors"),
					alt: "",
					draggable: "false",
					style: { left: `${((t.x - e.x) / e.w * 100).toFixed(1)}%` }
				}, "monitor-" + t.id)),
				/* @__PURE__ */ (0, U.jsx)("span", { className: "bureau-longdesk-lamp" })
			]
		}, "bank-" + e.id);
	}) : null;
}
function Us({ agent: e }) {
	let t = e.desk;
	if (!t) return null;
	let n = {
		left: Bs(t.x),
		top: Vs(t.y - t.h),
		width: Bs(t.w),
		height: Vs(t.h),
		zIndex: Math.round(e.y + 1)
	};
	return t.kind === "lounge" ? /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "bureau-sofa" + (e.dimmed ? " is-dim" : ""),
		style: n,
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ (0, U.jsx)("span", { className: "bureau-sofa-back" }),
			/* @__PURE__ */ (0, U.jsx)("span", { className: "bureau-sofa-seat" }),
			/* @__PURE__ */ (0, U.jsx)("span", { className: "bureau-sofa-glow" })
		]
	}) : /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "bureau-desk is-" + t.kind + (e.dimmed ? " is-dim" : ""),
		style: n,
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ (0, U.jsx)("span", { className: "bureau-desk-top" }),
			/* @__PURE__ */ (0, U.jsx)("img", {
				className: "bureau-desk-monitor",
				src: oo("monitors"),
				alt: "",
				draggable: "false"
			}),
			/* @__PURE__ */ (0, U.jsx)("span", { className: "bureau-desk-lamp" }),
			/* @__PURE__ */ (0, U.jsx)("span", { className: "bureau-desk-glow" })
		]
	});
}
function Ws({ agent: e, position: t, selected: n, stepClass: r, variant: i, onSelect: a, onOpen: o, stageBridge: s }) {
	let c = t?.x ?? e.x, l = t?.y ?? e.y, u = t?.y ?? e.y, d = [
		"work",
		"review",
		"waiting",
		"failed",
		"talk",
		"cheer",
		"done"
	].includes(e.state) || n;
	return /* @__PURE__ */ (0, U.jsxs)("button", {
		type: "button",
		className: "bureau-agent is-" + e.state + (e.dimmed ? " is-dim" : "") + (n ? " is-selected" : "") + (r ? " " + r : ""),
		style: {
			left: Bs(c),
			top: Vs(l),
			"--s": e.scale * (i.figure || 1),
			"--ring": e.accent,
			zIndex: Math.round(u + (n ? .5 : 0))
		},
		"data-agent": e.id,
		"data-role": e.role,
		"data-state": e.state,
		"data-layer": e.layer,
		onClick: () => a?.(e.id),
		onDoubleClick: () => o?.(e.id),
		onPointerEnter: () => s?.setPointerTarget?.(e.id),
		onPointerLeave: () => s?.setPointerTarget?.(null),
		onFocus: () => s?.setPointerTarget?.(e.id),
		onBlur: () => s?.setPointerTarget?.(null),
		title: [
			e.name,
			e.stateLabel,
			e.task,
			e.jobId
		].filter(Boolean).join(" · "),
		"aria-label": [
			e.name,
			e.stateLabel,
			e.roomLabel,
			e.lockMissing ? "Lock fehlt" : ""
		].filter(Boolean).join(", "),
		children: [
			/* @__PURE__ */ (0, U.jsx)("span", {
				className: "bureau-shadow",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, U.jsxs)("span", {
				className: "bureau-figure",
				children: [/* @__PURE__ */ (0, U.jsx)("span", {
					className: "bureau-state-dot",
					"data-state": e.state,
					"aria-hidden": "true"
				}), /* @__PURE__ */ (0, U.jsx)(js, {
					role: e.role,
					pool: e.pool,
					state: e.state,
					alt: "",
					forceIcon: i.icons,
					silhouette: e.pool === "jenova"
				})]
			}),
			e.state === "talk" ? /* @__PURE__ */ (0, U.jsx)("span", {
				className: "bureau-bubble",
				"aria-hidden": "true",
				children: e.task ? e.task.slice(0, 34) : "…"
			}) : null,
			r === "is-step-skill" ? /* @__PURE__ */ (0, U.jsx)("span", {
				className: "bureau-skill-ring",
				"aria-hidden": "true"
			}) : null,
			e.lockMissing ? /* @__PURE__ */ (0, U.jsx)("span", {
				className: "bureau-lock",
				children: "Lock fehlt"
			}) : null,
			/* @__PURE__ */ (0, U.jsxs)("span", {
				className: "bureau-tag" + (d ? " is-shown" : ""),
				children: [
					/* @__PURE__ */ (0, U.jsx)("b", { children: e.name }),
					/* @__PURE__ */ (0, U.jsx)("em", { children: e.stateLabel }),
					e.lockMissing ? /* @__PURE__ */ (0, U.jsx)("i", {
						className: "is-lock",
						children: "Lock fehlt"
					}) : null
				]
			})
		]
	});
}
function Gs({ scene: e, variant: t, selectedId: n, positions: r, situation: i, schedulerSteps: a = [], onSelect: o, onOpen: s, onFocusRoom: c, onVariant: l, stageBridge: u, now: d, status: f, progression: p, recentEvents: m, reducedMotion: h = !1, store: g }) {
	if (t.canvas) return /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "bureau-stage is-theater",
		"data-variant": t.id,
		"aria-label": "Leitstand: Bühne",
		children: [/* @__PURE__ */ (0, U.jsx)(ks, {
			store: g,
			scene: e,
			situation: i,
			positions: r,
			now: d,
			reducedMotion: h,
			onOpenAgent: s
		}), /* @__PURE__ */ (0, U.jsxs)("header", {
			className: "bureau-top",
			children: [
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "bureau-brand",
					children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Büro" }), /* @__PURE__ */ (0, U.jsx)("em", { children: "2.0" })]
				}),
				/* @__PURE__ */ (0, U.jsx)("div", {
					className: "bureau-views",
					role: "group",
					"aria-label": "Ansicht",
					children: as.map((e) => /* @__PURE__ */ (0, U.jsx)("button", {
						type: "button",
						className: e.id === t.id ? "on" : "",
						onClick: () => l?.(e.id),
						title: e.hint,
						"aria-pressed": e.id === t.id,
						children: e.label
					}, e.id))
				}),
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "bureau-meta",
					children: [/* @__PURE__ */ (0, U.jsx)("span", {
						className: "bureau-conn is-" + e.signals.connection,
						children: e.signals.connection
					}), /* @__PURE__ */ (0, U.jsxs)("span", { children: [e.agents.length, " Agenten"] })]
				})
			]
		})]
	});
	let v = Array.isArray(a) ? a.slice(-16) : [], y = (0, _.useMemo)(() => new Map(e.agents.map((e) => [e.id, {
		x: r?.[e.id]?.x ?? e.x,
		y: (r?.[e.id]?.y ?? e.y) - 70
	}])), [e.agents, r]), b = e.agents.find((e) => e.id === n) || null, x = e.focus ? `${((e.focus.x + e.focus.w / 2) / 10.6).toFixed(1)}% ${((e.focus.y + e.focus.h / 2) / 5.6).toFixed(1)}%` : "50% 50%";
	return /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "bureau-stage" + (h ? " is-reduced" : ""),
		"data-variant": t.id,
		"data-focus": e.focus?.id || "all",
		"data-connection": e.signals.connection,
		"aria-label": "Büro 2.0: Räume, Arbeitsplätze und Agenten des Werks",
		children: [
			/* @__PURE__ */ (0, U.jsx)("div", {
				className: "bureau-camera",
				children: /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "bureau-world",
					style: { "--cam-origin": x },
					children: [
						/* @__PURE__ */ (0, U.jsx)("img", {
							className: "bureau-backwall",
							src: ro(i),
							alt: "",
							draggable: "false"
						}),
						/* @__PURE__ */ (0, U.jsx)("div", {
							className: "bureau-wall-shade",
							"aria-hidden": "true"
						}),
						/* @__PURE__ */ (0, U.jsx)("div", {
							className: "bureau-floor",
							"aria-hidden": "true"
						}),
						/* @__PURE__ */ (0, U.jsx)(Fs, {
							scene: e,
							variant: t,
							positions: r,
							animated: t.fx && !h
						}),
						/* @__PURE__ */ (0, U.jsx)(zs, { enabled: t.fx && !h }),
						e.zones.map((e) => /* @__PURE__ */ (0, U.jsxs)("button", {
							type: "button",
							className: "bureau-room is-" + e.kind + (e.active ? " is-active" : "") + (e.dimmed ? " is-dim" : ""),
							"data-room": e.id,
							style: {
								left: Bs(e.x),
								top: Vs(e.y),
								width: Bs(e.w),
								height: Vs(e.h)
							},
							onClick: () => c?.(e.id),
							"aria-pressed": e.active,
							title: `${e.label}: ${e.count} Agent${e.count === 1 ? "" : "en"}`,
							children: [/* @__PURE__ */ (0, U.jsx)("span", {
								className: "bureau-room-label",
								children: e.label
							}), e.count ? /* @__PURE__ */ (0, U.jsx)("span", {
								className: "bureau-room-count",
								children: e.count
							}) : null]
						}, e.id)),
						/* @__PURE__ */ (0, U.jsx)(Hs, {
							agents: e.agents,
							rooms: e.zones
						}),
						e.agents.map((e) => /* @__PURE__ */ (0, U.jsx)(Us, { agent: e }, "desk-" + e.id)),
						e.agents.map((e) => /* @__PURE__ */ (0, U.jsx)(Ws, {
							agent: e,
							position: r?.[e.id],
							selected: e.id === n,
							stepClass: As(v, e),
							variant: t,
							onSelect: o,
							onOpen: s,
							stageBridge: u
						}, e.id)),
						/* @__PURE__ */ (0, U.jsx)("div", {
							className: "bureau-front",
							"aria-hidden": "true"
						}),
						t.fx ? /* @__PURE__ */ (0, U.jsx)("svg", {
							className: "bureau-fx",
							viewBox: "0 0 1060 560",
							preserveAspectRatio: "none",
							"aria-hidden": "true",
							children: /* @__PURE__ */ (0, U.jsx)(q, {
								nodes: e.agents.map((e) => ({
									id: e.id,
									role: e.role
								})),
								posOf: y,
								jobs: f?.jobs || [],
								progression: p || null,
								recentEvents: m || [],
								now: d
							})
						}) : null
					]
				})
			}),
			/* @__PURE__ */ (0, U.jsxs)("header", {
				className: "bureau-top",
				children: [
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "bureau-brand",
						children: [/* @__PURE__ */ (0, U.jsx)("span", { children: "Büro" }), /* @__PURE__ */ (0, U.jsx)("em", { children: "2.0" })]
					}),
					/* @__PURE__ */ (0, U.jsx)("div", {
						className: "bureau-views",
						role: "group",
						"aria-label": "Ansicht",
						children: as.map((e) => /* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							className: e.id === t.id ? "on" : "",
							onClick: () => l?.(e.id),
							title: e.hint,
							"aria-pressed": e.id === t.id,
							children: e.label
						}, e.id))
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "bureau-rooms",
						role: "group",
						"aria-label": "Raum wählen",
						children: [/* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							className: e.focus ? "" : "on",
							onClick: () => c?.(null),
							children: "Alle"
						}), e.zones.map((e) => /* @__PURE__ */ (0, U.jsx)("button", {
							type: "button",
							className: e.active ? "on" : "",
							onClick: () => c?.(e.id),
							children: e.label
						}, e.id))]
					}),
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "bureau-meta",
						children: [
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: "bureau-conn is-" + e.signals.connection,
								children: e.signals.connection
							}),
							/* @__PURE__ */ (0, U.jsx)("span", { children: eo[i]?.label || i }),
							/* @__PURE__ */ (0, U.jsxs)("span", { children: [e.agents.length, " Agenten"] })
						]
					})
				]
			}),
			t.status ? /* @__PURE__ */ (0, U.jsxs)("footer", {
				className: "bureau-bottom",
				children: [/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "bureau-counts",
					"aria-label": "Zustände",
					children: [[
						"work",
						"review",
						"waiting",
						"failed",
						"done",
						"talk"
					].map((t) => {
						let n = e.counts[t] || 0;
						return n ? /* @__PURE__ */ (0, U.jsxs)("span", {
							className: "is-" + t,
							children: [/* @__PURE__ */ (0, U.jsx)("b", { children: n }), t === "work" ? "arbeitet" : t === "review" ? "prüft" : t === "waiting" ? "wartet" : t === "failed" ? "Problem" : t === "done" ? "fertig" : "im Gespräch"]
						}, t) : null;
					}), Object.values(e.counts).some(Boolean) ? null : /* @__PURE__ */ (0, U.jsx)("span", {
						className: "is-empty",
						children: "Keine laufende Arbeit"
					})]
				}), /* @__PURE__ */ (0, U.jsx)("div", {
					className: "bureau-selected-hint",
					children: b ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("b", { children: b.name }), /* @__PURE__ */ (0, U.jsx)("span", { children: b.stateLabel })] }) : /* @__PURE__ */ (0, U.jsx)("span", { children: "Figur wählen für die Akte · Raum wählen für den Fokus" })
				})]
			}) : null,
			e.empty ? /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "bureau-empty",
				children: [/* @__PURE__ */ (0, U.jsx)("b", { children: "Das Büro ist leer." }), /* @__PURE__ */ (0, U.jsx)("span", { children: e.missing || "Kein Agent im Status. Es wird nichts erfunden." })]
			}) : null
		]
	});
}
// factory/web/ui/stage/BureauContext.jsx
var Ks = {
	idle: "bereit",
	work: "arbeitet",
	walk: "unterwegs",
	talk: "im Gespräch",
	review: "prüft",
	cheer: "abgeschlossen",
	waiting: "wartet",
	failed: "Problem",
	done: "fertig"
};
function qs(e) {
	let t = new Date(e || "");
	return Number.isNaN(t.getTime()) ? "" : t.toLocaleTimeString("de-DE", {
		hour: "2-digit",
		minute: "2-digit"
	});
}
function Js({ scene: e, selected: t, open: n, onClose: r, onOpenAgent: i, onOpenJob: a, recentEvents: o = [], progression: s = null }) {
	if (!n) return null;
	let c = e.agents.filter((t) => [
		"work",
		"review",
		"waiting",
		"failed",
		"talk"
	].includes(t.state) && (!e.focus || t.zone === e.focus.id)), l = (s?.recentImpulses || []).filter((e) => !t || e.agentId === t.id || e.role === t.role).slice(0, 4), u = (o || []).slice(-6).reverse();
	return /* @__PURE__ */ (0, U.jsxs)("aside", {
		className: "bureau-context",
		"aria-label": "Büro-Lage",
		children: [/* @__PURE__ */ (0, U.jsxs)("header", {
			className: "bureau-context-head",
			children: [/* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("span", {
				className: "bureau-context-kicker",
				children: t ? "Agent" : "Lage"
			}), /* @__PURE__ */ (0, U.jsx)("h3", { children: t ? t.name : "Was gerade läuft" })] }), /* @__PURE__ */ (0, U.jsx)("button", {
				type: "button",
				className: "bureau-context-close",
				onClick: r,
				"aria-label": "Kontext schließen",
				children: "×"
			})]
		}), t ? /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "bureau-context-body",
			children: [
				/* @__PURE__ */ (0, U.jsx)("div", {
					className: "bureau-context-hero",
					"data-state": t.state,
					children: /* @__PURE__ */ (0, U.jsx)("img", {
						src: wt(t.pool),
						alt: "",
						draggable: "false"
					})
				}),
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "bureau-context-state",
					"data-state": t.state,
					children: [
						/* @__PURE__ */ (0, U.jsx)("span", {
							className: "bureau-state-dot",
							"data-state": t.state,
							"aria-hidden": "true"
						}),
						/* @__PURE__ */ (0, U.jsx)("b", { children: Ks[t.state] || t.state }),
						/* @__PURE__ */ (0, U.jsx)("span", { children: t.roomLabel })
					]
				}),
				/* @__PURE__ */ (0, U.jsx)("p", {
					className: "bureau-context-task",
					children: t.task || "Kein laufender Auftrag. Die Figur steht an ihrem Platz."
				}),
				/* @__PURE__ */ (0, U.jsxs)("dl", {
					className: "bureau-context-facts",
					children: [
						/* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("dt", { children: "Rolle" }), /* @__PURE__ */ (0, U.jsx)("dd", { children: t.role })] }),
						/* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("dt", { children: "Platz" }), /* @__PURE__ */ (0, U.jsx)("dd", { children: t.stationId })] }),
						t.jobId ? /* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("dt", { children: "Job" }), /* @__PURE__ */ (0, U.jsx)("dd", { children: t.jobId })] }) : null,
						t.lockMissing ? /* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("dt", { children: "Lock" }), /* @__PURE__ */ (0, U.jsx)("dd", {
							className: "is-warn",
							children: "fehlt"
						})] }) : null
					]
				}),
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "bureau-context-actions",
					children: [/* @__PURE__ */ (0, U.jsx)("button", {
						type: "button",
						onClick: () => i?.(t.id),
						children: "Akte öffnen"
					}), t.jobId ? /* @__PURE__ */ (0, U.jsx)("button", {
						type: "button",
						className: "ghost",
						onClick: () => a?.(t.jobId),
						children: "Job ansehen"
					}) : null]
				}),
				l.length ? /* @__PURE__ */ (0, U.jsxs)("section", {
					className: "bureau-context-section",
					children: [/* @__PURE__ */ (0, U.jsx)("h4", { children: "Lernen" }), l.map((e, t) => /* @__PURE__ */ (0, U.jsxs)("p", { children: [
						/* @__PURE__ */ (0, U.jsx)("b", { children: e.skillName || e.skillKey || "Skill" }),
						" ",
						e.summary || e.action || ""
					] }, (e.at || "") + t))]
				}) : null
			]
		}) : /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "bureau-context-body",
			children: [
				/* @__PURE__ */ (0, U.jsx)("div", {
					className: "bureau-context-counts",
					children: [
						"work",
						"review",
						"waiting",
						"failed",
						"done"
					].map((t) => /* @__PURE__ */ (0, U.jsxs)("span", {
						"data-state": t,
						children: [/* @__PURE__ */ (0, U.jsx)("b", { children: e.counts[t] || 0 }), Ks[t]]
					}, t))
				}),
				/* @__PURE__ */ (0, U.jsxs)("section", {
					className: "bureau-context-section",
					children: [/* @__PURE__ */ (0, U.jsx)("h4", { children: "Im Raum" }), c.length ? c.slice(0, 7).map((e) => /* @__PURE__ */ (0, U.jsxs)("button", {
						type: "button",
						className: "bureau-context-row",
						onClick: () => i?.(e.id),
						children: [
							/* @__PURE__ */ (0, U.jsx)("span", {
								className: "bureau-state-dot",
								"data-state": e.state,
								"aria-hidden": "true"
							}),
							/* @__PURE__ */ (0, U.jsx)("b", { children: e.name }),
							/* @__PURE__ */ (0, U.jsx)("span", { children: e.task || Ks[e.state] })
						]
					}, e.id)) : /* @__PURE__ */ (0, U.jsx)("p", { children: "Keine laufende Arbeit. Die Figuren sind bereit." })]
				}),
				/* @__PURE__ */ (0, U.jsxs)("section", {
					className: "bureau-context-section",
					children: [/* @__PURE__ */ (0, U.jsx)("h4", { children: "Zuletzt" }), u.length ? u.map((e, t) => /* @__PURE__ */ (0, U.jsxs)("p", {
						className: "bureau-context-event",
						children: [
							/* @__PURE__ */ (0, U.jsx)("span", { children: qs(e.t || e.at) }),
							/* @__PURE__ */ (0, U.jsx)("b", { children: String(e.type || "Ereignis") }),
							e.role ? /* @__PURE__ */ (0, U.jsx)("em", { children: e.role }) : null
						]
					}, (e.id || "") + t)) : /* @__PURE__ */ (0, U.jsx)("p", { children: "Keine neuen Ereignisse." })]
				})
			]
		})]
	});
}
// factory/ui/bureau-motion.js
function Ys(e = []) {
	let t = 0;
	for (let n = 1; n < e.length; n += 1) t += Math.hypot(e[n].x - e[n - 1].x, e[n].y - e[n - 1].y);
	return t;
}
function Xs(e = [], t = 0) {
	if (!e.length) return {
		x: 0,
		y: 0
	};
	if (e.length === 1) return { ...e[0] };
	let n = Math.min(1, Math.max(0, Number(t) || 0)), r = Ys(e);
	if (r === 0) return { ...e[e.length - 1] };
	let i = n * r;
	for (let t = 1; t < e.length; t += 1) {
		let n = e[t - 1], r = e[t], a = Math.hypot(r.x - n.x, r.y - n.y);
		if (i <= a || t === e.length - 1) {
			let e = a === 0 ? 0 : Math.min(1, i / a);
			return {
				x: n.x + (r.x - n.x) * e,
				y: n.y + (r.y - n.y) * e
			};
		}
		i -= a;
	}
	return { ...e[e.length - 1] };
}
function Zs(e, t = [], n) {
	let r = [{
		x: e.x,
		y: e.y
	}, ...t.slice(1)], i = r[r.length - 1];
	return i && i.x === n.x && i.y === n.y || r.push({
		x: n.x,
		y: n.y
	}), r;
}
function Qs(e = [], t = .22) {
	return Math.max(420, Math.min(2400, Ys(e) / t));
}
// factory/web/ui/stage/useBureauMotion.js
function $s(e = [], t = !0) {
	let [n, r] = (0, _.useState)(() => {
		let t = {};
		for (let n of e) t[n.id] = {
			x: n.x,
			y: n.y
		};
		return t;
	}), i = (0, _.useRef)(n), a = (0, _.useRef)({}), o = (0, _.useRef)(/* @__PURE__ */ new Map()), s = (0, _.useRef)(0);
	return (0, _.useEffect)(() => {
		i.current = n;
	}, [n]), (0, _.useEffect)(() => {
		let n = { ...i.current }, s = !1;
		for (let r of e) {
			let e = n[r.id] || {
				x: r.x,
				y: r.y
			}, i = r.target || {
				x: r.x,
				y: r.y
			}, c = a.current[r.id], l = !c || c.x !== i.x || c.y !== i.y;
			if (a.current[r.id] = i, !t) {
				(e.x !== i.x || e.y !== i.y) && (n[r.id] = {
					x: i.x,
					y: i.y
				}, s = !0), o.current.delete(r.id);
				continue;
			}
			if (!l) continue;
			if (Math.hypot(i.x - e.x, i.y - e.y) < 1) {
				n[r.id] = {
					x: i.x,
					y: i.y
				}, o.current.delete(r.id);
				continue;
			}
			let u = Zs(e, r.path || [], i);
			o.current.set(r.id, {
				path: u,
				start: performance.now(),
				duration: Qs(u)
			}), s = !0;
		}
		s && (i.current = n, r(n));
	}, [e, t]), (0, _.useEffect)(() => {
		if (!t) return;
		let e = (t) => {
			let n = !1, a = { ...i.current };
			for (let [e, r] of o.current) {
				let i = Math.min(1, (t - r.start) / r.duration);
				a[e] = Xs(r.path, i), i >= 1 ? o.current.delete(e) : n = !0;
			}
			i.current = a, r(a), n && (s.current = requestAnimationFrame(e));
		};
		return s.current = requestAnimationFrame(e), () => cancelAnimationFrame(s.current);
	}, [t, e]), n;
}
// factory/web/ui/stage/BureauWorkspace.jsx
function ec() {
	let [e, t] = (0, _.useState)(() => Date.now());
	return (0, _.useEffect)(() => {
		let e = setInterval(() => t(Date.now()), 15e3);
		return () => clearInterval(e);
	}, []), e;
}
function tc({ store: e, stageBridge: t, schedulerSteps: n = [] }) {
	let r = H(e, e.selectors.stage, Je), i = H(e, (e) => !!e.reducedMotion), a = ec(), [o, s] = (0, _.useState)(() => typeof window < "u" && window.matchMedia?.("(max-width: 620px)")?.matches ? "office" : null), [c, l] = (0, _.useState)(null), [u, d] = (0, _.useState)("theater"), [f, p] = (0, _.useState)(!1), m = r.status || {
		jobs: [],
		agents: []
	}, h = (0, _.useMemo)(() => is({
		status: m,
		routing: r.routing || { keys: [] },
		board: r.board || { threads: [] },
		connection: r.connection || {},
		focusZone: o,
		now: a
	}), [
		m,
		r.routing,
		r.board,
		r.connection,
		o,
		a
	]), g = os(u), v = $s(g.canvas ? [] : h.agents, g.motion && !i), y = ao(new Date(a), m.jobs || []), b = h.agents.find((e) => e.id === c) || null;
	(0, _.useEffect)(() => {
		c && !h.agents.some((e) => e.id === c) && l(null);
	}, [h.agents, c]);
	let x = (t) => {
		t && e.openAgentDossier(t, null).catch((t) => e.showToast("Agent nicht lesbar: " + t.message));
	};
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "bureau-workspace",
		"data-variant": g.id,
		children: [/* @__PURE__ */ (0, U.jsx)(Gs, {
			scene: h,
			variant: g,
			selectedId: c,
			positions: v,
			situation: y,
			schedulerSteps: n,
			onSelect: (e) => {
				l((t) => t === e ? null : e), p(!0);
			},
			onOpen: x,
			onFocusRoom: (e) => s((t) => t === e ? null : e),
			onVariant: (e) => {
				d(e), e === "focus" && b && s(b.zone), e === "compact" && p(!0);
			},
			stageBridge: t,
			now: a,
			status: m,
			progression: r.progression,
			recentEvents: r.recentEvents,
			reducedMotion: i,
			store: e
		}), /* @__PURE__ */ (0, U.jsx)(Js, {
			scene: h,
			selected: b,
			open: f,
			onClose: () => p(!1),
			onOpenAgent: x,
			onOpenJob: (t) => {
				t && e.openJobDossier(t).catch((t) => e.showToast("Job nicht lesbar: " + t.message));
			},
			recentEvents: r.recentEvents,
			progression: r.progression
		})]
	});
}
// factory/web/ui/panels.jsx
function nc({ store: e, render: t }) {
	let n = H(e, (e) => e.selectedSessionId || "");
	return (0, _.useEffect)(() => {
		e.setState(E());
	}, [n, e]), t(n);
}
function rc({ store: e }) {
	let t = H(e, e.selectors.toast);
	return /* @__PURE__ */ (0, U.jsx)("div", {
		className: "toast" + (t.visible ? " show" : ""),
		id: "toast",
		role: "status",
		"aria-live": "polite",
		children: t.message
	});
}
function ic() {
	let e = N();
	return e.set("topbar", {
		id: "topbar",
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(gt, { store: e })
	}), e.set("sidebar", {
		id: "sidebar",
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(Ut, { store: e })
	}), e.add("rail", {
		id: "chat",
		label: "Chat",
		order: 10,
		pane: "full",
		anchor: "p-chats",
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(nc, {
			store: e,
			render: (t) => /* @__PURE__ */ (0, U.jsx)(or, { store: e }, t)
		})
	}), e.add("rail", {
		id: "mission",
		label: "Forum",
		order: 20,
		pane: "split",
		anchor: "p-board",
		badge: ({ openPings: e }) => e,
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)(ti, { store: e }), /* @__PURE__ */ (0, U.jsx)(ii, { store: e })] })
	}), e.add("rail", {
		id: "monitor",
		label: "Verlauf",
		order: 30,
		pane: "monitor",
		anchor: "p-ledger",
		subnav: !0,
		group: !0,
		badge: ({ liveCount: e, jobsTotal: t }) => e || t
	}), e.add("monitor", {
		id: "ledger",
		label: "Vorgänge",
		order: 10,
		anchor: "p-ledger",
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(ai, { store: e })
	}), e.add("monitor", {
		id: "trace",
		label: "Strom",
		order: 20,
		anchor: "p-trace",
		mount: ({ store: e, stageBridge: t }) => /* @__PURE__ */ (0, U.jsx)(li, {
			store: e,
			stageBridge: t
		})
	}), e.add("monitor", {
		id: "sessions",
		label: "Kapitel",
		order: 40,
		anchor: "p-sessions",
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(qr, { store: e })
	}), e.add("stage", {
		id: "swarm",
		label: "Gilde",
		order: 10,
		mount: ({ store: e, stageBridge: t }) => /* @__PURE__ */ (0, U.jsx)(Ho, {
			store: e,
			stageBridge: t
		})
	}), e.add("stage", {
		id: "bureau",
		label: "Büro",
		order: 15,
		mount: ({ store: e, stageBridge: t, schedulerSteps: n }) => /* @__PURE__ */ (0, U.jsx)(tc, {
			store: e,
			stageBridge: t,
			schedulerSteps: n
		})
	}), e.add("stage", {
		id: "router",
		label: "Routing",
		order: 20,
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(yo, { store: e })
	}), e.add("overlay", {
		id: "drawer",
		order: 10,
		mount: ({ store: e, stageBridge: t }) => /* @__PURE__ */ (0, U.jsx)(fa, {
			store: e,
			stageBridge: t
		})
	}), e.add("overlay", {
		id: "release",
		order: 20,
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(ma, { store: e })
	}), e.add("overlay", {
		id: "level",
		order: 30,
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(Ba, { store: e })
	}), e.add("overlay", {
		id: "guild-level",
		order: 40,
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(Ga, { store: e })
	}), e.add("overlay", {
		id: "report",
		order: 45,
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(Ua, { store: e })
	}), e.add("overlay", {
		id: "toast",
		order: 50,
		mount: ({ store: e }) => /* @__PURE__ */ (0, U.jsx)(rc, { store: e })
	}), e;
}
// factory/web/BuehnenText.jsx
var ac = 320, oc = 900, sc = 240;
function cc() {
	return typeof window < "u" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
function lc({ store: e }) {
	let t = H(e, (e) => e.guild), n = H(e, (e) => e.idleDialog), r = H(e, (e) => e.board), i = H(e, (e) => e.recentEvents), a = H(e, (e) => e.reducedMotion), [o, s] = (0, _.useState)([]), [c, l] = (0, _.useState)(!1), [u, d] = (0, _.useState)([]), [f, p] = (0, _.useState)(null), [m, h] = (0, _.useState)(null), [g, v] = (0, _.useState)(!1), [y, b] = (0, _.useState)(null), [x, S] = (0, _.useState)(null), C = (0, _.useRef)(null), w = (0, _.useRef)(/* @__PURE__ */ new Set()), T = (0, _.useRef)(/* @__PURE__ */ new Set()), E = (0, _.useRef)(0), D = (e, t) => {
		let n = setTimeout(() => {
			T.current.delete(n), e();
		}, t);
		return T.current.add(n), n;
	}, O = () => {
		for (let e of T.current) clearTimeout(e);
		T.current.clear();
	};
	(0, _.useEffect)(() => {
		if (!c) return;
		let e = (e) => {
			e.key === "Escape" && l(!1);
		};
		return document.addEventListener("keydown", e), () => document.removeEventListener("keydown", e);
	}, [c]), (0, _.useEffect)(() => {
		if (t) return;
		let e = !0;
		return L("/api/identities").then((t) => {
			e && s((Array.isArray(t?.identities) ? t.identities : []).filter((e) => e?.latest?.stage || e?.stageText));
		}).catch(() => {}), () => {
			e = !1;
		};
	}, [t]);
	let k = (0, _.useMemo)(() => Ia({
		board: r,
		recentEvents: i,
		guild: t,
		fallback: o,
		idleDialog: n
	}), [
		r,
		i,
		t,
		o,
		n
	]);
	(0, _.useEffect)(() => {
		let e = k.filter((e) => !w.current.has(e.id));
		if (!e.length) return;
		for (let t of e) w.current.add(t.id);
		w.current.size > 500 && (w.current = new Set([...w.current].slice(-500)));
		let t = Date.now() - va;
		d((n) => [...n, ...e].filter((e) => !e.at || e.at >= t).slice(-6));
	}, [k]), (0, _.useEffect)(() => {
		if (f || !u.length) return;
		let [e, ...t] = u;
		d(t), p(e);
	}, [f, u]), (0, _.useEffect)(() => {
		f && h(f);
	}, [f]);
	let A = (e, t) => {
		if (typeof document > "u") return null;
		let n = C.current?.offsetParent || document.querySelector(".netwrap");
		if (!n) return null;
		let r = Array.from(document.querySelectorAll(".pn-node")), i = String(e || "").toLowerCase(), a = String(t || "").toLowerCase(), o = we(i), s = i && r.find((e) => we(e.dataset.role || "").toLowerCase() === o) || a && r.find((e) => String(e.getAttribute("aria-label") || "").toLowerCase().includes(a)) || null;
		if (!s) return null;
		let c = n.getBoundingClientRect(), l = s.getBoundingClientRect();
		return {
			x: l.left - c.left + l.width / 2,
			y: l.top - c.top,
			midY: l.top - c.top + l.height * .42,
			w: c.width,
			h: c.height
		};
	}, j = (e) => {
		let t = C.current?.offsetWidth || 240, n = C.current?.offsetHeight || 120, r = e?.w || 480, i = e?.h || 220;
		return {
			x: Math.min(r - t / 2 - 8, Math.max(t / 2 + 8, e?.x ?? r / 2)),
			y: Math.min(i - 4, Math.max(n + 12, e?.y ?? n + 12))
		};
	};
	(0, _.useEffect)(() => {
		if (!f) {
			S(null);
			return;
		}
		let e = () => S(j(A(f.role, f.castName)));
		e();
		let t = setInterval(e, 500);
		return window.addEventListener("resize", e), () => {
			clearInterval(t), window.removeEventListener("resize", e);
		};
	}, [f]), (0, _.useEffect)(() => {
		if (!f) return;
		let e = E.current + 1;
		if (E.current = e, O(), v(!1), b(null), c) return () => O();
		let t = f.durationMs || Sa(f.text), n = !!a || cc(), r = f.toRole ? A(f.toRole, f.toName) : null, i = A(f.role, f.castName) || x;
		for (let e of [r, i]) e && e.midY === void 0 && (e.midY = e.y);
		let o = () => {
			e === E.current && (b(null), v(!1), p(null));
		};
		return D(() => {
			e === E.current && v(!0);
		}, Math.max(0, t - ac)), D(() => {
			e === E.current && (!i || !r ? o() : n ? (b({
				jump: !0,
				from: i,
				to: r,
				color: f.color,
				text: f.text,
				fromName: f.speaker,
				toName: f.toName
			}), D(o, sc)) : (b({
				jump: !1,
				from: i,
				to: r,
				color: f.color,
				text: f.text,
				fromName: f.speaker,
				toName: f.toName
			}), D(o, oc)));
		}, t), () => {
			e === E.current && (E.current += 1), O();
		};
	}, [
		f,
		c,
		a
	]), (0, _.useEffect)(() => () => O(), []);
	let M = f || m, ee = !f && !u.length && !k.length, te = () => {
		M && l(!0);
	}, N = M ? [
		V(M.role),
		M.level ? "Stufe " + M.level : "",
		M.toName ? "an " + M.toName : ""
	].filter(Boolean).join(" · ") : "";
	return /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
		f && x ? /* @__PURE__ */ (0, U.jsxs)("button", {
			ref: C,
			type: "button",
			className: "l4-buehnen-bubble" + (g ? " is-dispatching" : ""),
			"aria-live": "polite",
			title: "Ganzen Bühnen-Text öffnen",
			onClick: te,
			style: {
				left: `${x.x}px`,
				top: `${x.y}px`,
				"--bubble-accent": f.color.accent,
				"--bubble-strip": f.color.strip,
				"--bubble-paper": f.color.paper,
				"--bubble-ink": f.color.ink
			},
			children: [
				/* @__PURE__ */ (0, U.jsxs)("span", {
					className: "l4-bt-name",
					"aria-label": "Gilden-Identität",
					children: [/* @__PURE__ */ (0, U.jsx)("span", {
						className: "l4-bt-kicker",
						children: "Gilde"
					}), /* @__PURE__ */ (0, U.jsx)("b", { children: f.speaker })]
				}),
				/* @__PURE__ */ (0, U.jsxs)("span", {
					className: "l4-bt-cast",
					"aria-label": "Figur auf der Bühne",
					children: [
						/* @__PURE__ */ (0, U.jsx)("i", {
							style: { background: f.castAccent },
							"aria-hidden": "true"
						}),
						"Figur ",
						/* @__PURE__ */ (0, U.jsx)("b", { children: V(f.role) }),
						f.toName ? /* @__PURE__ */ (0, U.jsxs)("em", { children: ["→ ", f.toName] }) : null
					]
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "l4-bt-line",
					children: f.text
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "l4-bt-meta",
					children: N
				})
			]
		}) : null,
		ee ? /* @__PURE__ */ (0, U.jsxs)("button", {
			type: "button",
			className: "l4-buehnen-bubble is-idle",
			title: "Ganzen Bühnen-Text öffnen",
			onClick: () => l(!0),
			style: {
				left: "50%",
				top: "38%"
			},
			children: [/* @__PURE__ */ (0, U.jsx)("span", {
				className: "l4-bt-kicker",
				children: "Bühne"
			}), /* @__PURE__ */ (0, U.jsx)("span", {
				className: "l4-bt-line",
				children: "Die Bühne wartet auf den ersten Zug."
			})]
		}) : null,
		y ? /* @__PURE__ */ (0, U.jsx)("svg", {
			className: "l4-dialog-route",
			"aria-hidden": "true",
			children: /* @__PURE__ */ (0, U.jsx)("line", {
				x1: y.jump ? y.to.x : y.from.x,
				y1: y.jump ? y.to.midY : y.from.midY,
				x2: y.to.x,
				y2: y.to.midY,
				stroke: y.color.accent
			})
		}) : null,
		y ? /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "l4-dialog-letter" + (y.jump ? " is-jump" : ""),
			"aria-hidden": "true",
			style: {
				left: `${y.jump ? y.to.x : y.from.x}px`,
				top: `${y.jump ? y.to.midY : y.from.midY}px`,
				"--lx": `${y.to.x - y.from.x}px`,
				"--ly": `${y.to.midY - y.from.midY}px`,
				"--letter-paper": y.color.paper,
				"--letter-ink": y.color.ink,
				"--letter-accent": y.color.accent
			},
			children: [
				/* @__PURE__ */ (0, U.jsx)("span", { className: "l4-letter-flap" }),
				/* @__PURE__ */ (0, U.jsxs)("span", {
					className: "l4-letter-route",
					children: [
						y.fromName,
						" ",
						/* @__PURE__ */ (0, U.jsx)("i", { children: "→" }),
						" ",
						y.toName || "Bühne"
					]
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "l4-letter-text",
					children: y.text
				})
			]
		}) : null,
		c && M ? /* @__PURE__ */ (0, U.jsx)("div", {
			className: "l4-bt-full-backdrop",
			role: "presentation",
			onMouseDown: (e) => {
				e.target === e.currentTarget && l(!1);
			},
			children: /* @__PURE__ */ (0, U.jsxs)("section", {
				className: "l4-bt-full",
				role: "dialog",
				"aria-modal": "true",
				"aria-label": "Bühnen-Text",
				children: [
					/* @__PURE__ */ (0, U.jsxs)("header", {
						className: "l4-bt-full-head",
						children: [
							/* @__PURE__ */ (0, U.jsxs)("span", {
								className: "l4-bt-name is-full",
								style: {
									"--bubble-strip": M.color.strip,
									"--bubble-paper": M.color.paper
								},
								children: [/* @__PURE__ */ (0, U.jsx)("span", {
									className: "l4-bt-kicker",
									children: "Gilde"
								}), /* @__PURE__ */ (0, U.jsx)("b", { children: M.speaker })]
							}),
							/* @__PURE__ */ (0, U.jsxs)("span", {
								className: "l4-bt-cast is-full",
								children: [
									/* @__PURE__ */ (0, U.jsx)("i", {
										style: { background: M.castAccent },
										"aria-hidden": "true"
									}),
									"Figur ",
									/* @__PURE__ */ (0, U.jsx)("b", { children: M.castName }),
									M.toName ? /* @__PURE__ */ (0, U.jsxs)("em", { children: ["→ ", M.toName] }) : null
								]
							}),
							/* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								className: "ghost",
								onClick: () => l(!1),
								children: "schließen"
							})
						]
					}),
					/* @__PURE__ */ (0, U.jsx)("p", {
						className: "l4-bt-full-line",
						children: M.text
					}),
					/* @__PURE__ */ (0, U.jsx)("p", {
						className: "l4-bt-full-quote",
						children: N
					})
				]
			})
		}) : null
	] });
}
// factory/web/GuildHall.jsx
var uc = de, dc = Object.freeze({
	shinon: "Orchestration · Ranking · Error-Detection",
	vannon: "System-Maintainer · Contract · Issue-Reporting",
	lhytaria: "Offjobs · Hintergrund-Edit",
	lillith: "Gegenprobe · Inverse Dialoge · Ton-zu-Metrik",
	jenova: "Skill-Fusion · Kausalitaet · Musterchecks"
});
function fc(e) {
	return dc[e?.id] || "Legacy-Agent";
}
function pc(e, t = 190) {
	let n = String(e || "").replace(/\s+/g, " ").trim();
	return n.length > t ? `${n.slice(0, t - 1)}…` : n;
}
function mc(e, t) {
	let n = Array.isArray(e?.legacy) ? e.legacy : [];
	return n.find((e) => e.agentKey === `legacy-${t.id}`) || n.find((e) => e.name === t.name) || null;
}
function hc({ core: e, member: t, index: n, selected: r, onSelect: i }) {
	let a = !t, o = po(e.id);
	return /* @__PURE__ */ (0, U.jsxs)("button", {
		type: "button",
		className: "gh-fig" + (r ? " is-on" : "") + (a ? " is-empty" : ""),
		style: { "--gh-accent": e.accent },
		"aria-pressed": r,
		"aria-label": `${e.name}, ${e.perspective}${t ? `, ${t.agentKey}` : ", kein Runtime-Agent"}`,
		onClick: () => i(n),
		onFocus: () => i(n),
		"data-role": e.role,
		children: [/* @__PURE__ */ (0, U.jsx)("span", {
			className: "gh-figure",
			"aria-hidden": "true",
			children: o ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("span", {
				className: "gh-sil gh-pose-a",
				style: {
					WebkitMaskImage: `url("${go(e.id, "a")}")`,
					maskImage: `url("${go(e.id, "a")}")`
				}
			}), /* @__PURE__ */ (0, U.jsx)("span", {
				className: "gh-sil gh-pose-b",
				style: {
					WebkitMaskImage: `url("${go(e.id, "b")}")`,
					maskImage: `url("${go(e.id, "b")}")`
				}
			})] }) : /* @__PURE__ */ (0, U.jsx)("span", {
				className: "gh-sil gh-sil-missing",
				children: "Bild fehlt"
			})
		}), /* @__PURE__ */ (0, U.jsxs)("span", {
			className: "gh-plate",
			children: [
				/* @__PURE__ */ (0, U.jsx)("b", { children: e.name }),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "gh-plate-role",
					children: e.perspective
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "gh-plate-id",
					children: t ? t.agentKey : "Kein Runtime-Agent"
				})
			]
		})]
	});
}
function gc({ skills: e }) {
	let t = Array.isArray(e) ? e : [];
	return t.length ? /* @__PURE__ */ (0, U.jsx)("ul", {
		className: "gh-skills",
		children: t.slice(0, 8).map((e) => /* @__PURE__ */ (0, U.jsxs)("li", {
			className: e.isSecretPower ? "is-secret" : "",
			children: [/* @__PURE__ */ (0, U.jsx)("span", {
				className: "gh-skill-name",
				children: e.name
			}), /* @__PURE__ */ (0, U.jsxs)("span", {
				className: "gh-skill-meta",
				children: [
					e.isSecretPower ? "⚡ " : "",
					"Lv ",
					e.level,
					e.domain ? ` · ${e.domain}` : ""
				]
			})]
		}, e.key || e.name))
	}) : /* @__PURE__ */ (0, U.jsx)("p", {
		className: "gh-note",
		children: "Noch kein Skill im Pool. Arbeit fuellt ihn, nicht die Uhr."
	});
}
function _c({ store: e, open: t, onClose: n }) {
	let r = H(e, (e) => e.guild), i = H(e, (e) => !!e.guildLoading), [a, o] = (0, _.useState)(0), s = (0, _.useRef)(null), c = (0, _.useRef)(n);
	c.current = n, (0, _.useEffect)(() => {
		if (!t) return;
		e.loadGuild?.(), o(0);
		let n = (e) => {
			e.key === "Escape" ? (e.stopPropagation(), c.current()) : e.key === "ArrowRight" || e.key === "ArrowDown" ? (e.preventDefault(), o((e) => (e + 1) % uc.length)) : (e.key === "ArrowLeft" || e.key === "ArrowUp") && (e.preventDefault(), o((e) => (e - 1 + uc.length) % uc.length));
		};
		return document.addEventListener("keydown", n), requestAnimationFrame(() => s.current?.focus?.()), () => document.removeEventListener("keydown", n);
	}, [t, e]);
	let l = (0, _.useMemo)(() => uc.map((e) => ({
		core: e,
		member: mc(r, e)
	})), [r]);
	if (!t) return null;
	let u = l[a] || l[0], d = u?.member || null, f = (r?.team || []).filter((e) => e.role !== u?.core.role).slice(0, 10), p = Array.isArray(r?.identities) ? r.identities.length : 0, m = Number(r?.teamSize) || 12, h = Array.isArray(r?.legacy) ? r.legacy.length : 0;
	return /* @__PURE__ */ (0, U.jsx)("div", {
		className: "gh-backdrop",
		role: "presentation",
		onMouseDown: (e) => {
			e.target === e.currentTarget && n();
		},
		children: /* @__PURE__ */ (0, U.jsxs)("section", {
			className: "gh-window",
			role: "dialog",
			"aria-modal": "true",
			"aria-label": "Gilde",
			tabIndex: -1,
			ref: s,
			children: [/* @__PURE__ */ (0, U.jsxs)("header", {
				className: "gh-head",
				children: [
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "gh-head-title",
						children: [/* @__PURE__ */ (0, U.jsx)("span", {
							className: "gh-kicker",
							children: "Gilde"
						}), /* @__PURE__ */ (0, U.jsx)("b", { children: "Die fünf Perspektiven" })]
					}),
					/* @__PURE__ */ (0, U.jsx)("span", {
						className: "gh-count",
						children: r ? `Legacy ${h}/5 · Projektteam ${(r.team || []).length}/${m} · Pool ${p}` : "wird geladen"
					}),
					/* @__PURE__ */ (0, U.jsx)("button", {
						type: "button",
						className: "gh-close ghost",
						onClick: n,
						"aria-label": "Gilde schließen",
						children: "schließen"
					})
				]
			}), /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "gh-body",
				children: [/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "gh-hall",
					children: [
						/* @__PURE__ */ (0, U.jsx)("div", {
							className: "gh-arch",
							"aria-hidden": "true"
						}),
						/* @__PURE__ */ (0, U.jsx)("div", {
							className: "gh-figures",
							children: l.map(({ core: e, member: t }, n) => /* @__PURE__ */ (0, U.jsx)(hc, {
								core: e,
								member: t,
								index: n,
								selected: n === a,
								onSelect: o
							}, e.id))
						}),
						/* @__PURE__ */ (0, U.jsx)("div", {
							className: "gh-floor",
							"aria-hidden": "true"
						}),
						/* @__PURE__ */ (0, U.jsxs)("p", {
							className: "gh-hint",
							children: ["Zeigen, anklicken oder Pfeiltasten: die Figur wechselt die Pose.", i ? " Gilde wird neu geladen …" : ""]
						})
					]
				}), /* @__PURE__ */ (0, U.jsxs)("aside", {
					className: "gh-detail",
					"aria-live": "polite",
					children: [
						/* @__PURE__ */ (0, U.jsx)("span", {
							className: "gh-kicker",
							children: "Gewählt"
						}),
						/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "gh-id-head",
							children: [po(u?.core.id) ? /* @__PURE__ */ (0, U.jsx)("img", {
								className: "gh-photo",
								src: _o(u?.core.id),
								alt: "",
								draggable: "false"
							}) : /* @__PURE__ */ (0, U.jsx)("span", {
								className: "gh-photo gh-photo-missing",
								children: "Bild fehlt"
							}), /* @__PURE__ */ (0, U.jsxs)("div", {
								className: "gh-id-copy",
								children: [/* @__PURE__ */ (0, U.jsx)("h3", { children: u?.core.name }), /* @__PURE__ */ (0, U.jsx)("p", {
									className: "gh-perspective",
									children: u?.core.perspective
								})]
							})]
						}),
						d ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [
							/* @__PURE__ */ (0, U.jsxs)("div", {
								className: "gh-identity",
								children: [
									/* @__PURE__ */ (0, U.jsx)("b", { children: d.name }),
									/* @__PURE__ */ (0, U.jsx)("span", { children: d.roleLabel || d.role }),
									/* @__PURE__ */ (0, U.jsxs)("span", {
										className: "gh-model",
										children: [
											d.provider || "—",
											" / ",
											d.model || "kein Modell"
										]
									})
								]
							}),
							d.level === void 0 ? null : /* @__PURE__ */ (0, U.jsxs)("div", {
								className: "gh-xp",
								children: [/* @__PURE__ */ (0, U.jsxs)("div", {
									className: "gh-xp-head",
									children: [/* @__PURE__ */ (0, U.jsxs)("span", { children: ["Level ", d.level] }), /* @__PURE__ */ (0, U.jsxs)("span", { children: [
										d.xp,
										" / ",
										d.nextThreshold ?? "—",
										" EP"
									] })]
								}), /* @__PURE__ */ (0, U.jsx)("div", {
									className: "gh-xp-bar",
									"aria-hidden": "true",
									children: /* @__PURE__ */ (0, U.jsx)("i", { style: { width: `${Math.max(2, Math.min(100, Number(d.progressPct) || 0))}%` } })
								})]
							}),
							/* @__PURE__ */ (0, U.jsx)("h4", { children: "Zustand" }),
							/* @__PURE__ */ (0, U.jsx)("p", {
								className: "gh-state",
								children: pc(d.status || d.statusState || "ruht", 240)
							}),
							/* @__PURE__ */ (0, U.jsx)("h4", { children: "Skills" }),
							/* @__PURE__ */ (0, U.jsx)(gc, { skills: d.skills }),
							/* @__PURE__ */ (0, U.jsx)("h4", { children: "Belege" }),
							/* @__PURE__ */ (0, U.jsxs)("dl", {
								className: "gh-stats",
								children: [
									/* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("dt", { children: "Aufträge" }), /* @__PURE__ */ (0, U.jsx)("dd", { children: d.stats?.jobs ?? d.jobs ?? 0 })] }),
									/* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("dt", { children: "sauber" }), /* @__PURE__ */ (0, U.jsx)("dd", { children: d.stats ? d.stats.completed : "nicht erfasst" })] }),
									/* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("dt", { children: "gescheitert" }), /* @__PURE__ */ (0, U.jsx)("dd", { children: d.stats ? d.stats.failed : "nicht erfasst" })] }),
									/* @__PURE__ */ (0, U.jsxs)("div", { children: [/* @__PURE__ */ (0, U.jsx)("dt", { children: "Identität" }), /* @__PURE__ */ (0, U.jsx)("dd", { children: d.agentKey || d.id })] })
								]
							})
						] }) : /* @__PURE__ */ (0, U.jsxs)("p", {
							className: "gh-note",
							children: [
								"Kein Runtime-Agent. Diese Figur hat noch keine Zeile in der Agentenregistrierung.",
								` ${fc(u?.core)}`,
								" ist der vorgesehene Systemauftrag, nicht der Nachweis, dass er schon laeuft."
							]
						}),
						f.length ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: [/* @__PURE__ */ (0, U.jsx)("h4", { children: "Projektteam" }), /* @__PURE__ */ (0, U.jsx)("ul", {
							className: "gh-others",
							children: f.map((e) => /* @__PURE__ */ (0, U.jsxs)("li", { children: [/* @__PURE__ */ (0, U.jsx)("b", { children: e.name }), /* @__PURE__ */ (0, U.jsxs)("span", { children: [
								e.roleLabel || e.role,
								" · Lv ",
								e.level
							] })] }, e.id))
						})] }) : null
					]
				})]
			})]
		})
	});
}
// factory/web/Letters.jsx
var vc = 8200, yc = 500;
function bc({ store: e }) {
	let t = H(e, (e) => e.board), n = H(e, (e) => e.boardLoaded), r = H(e, (e) => e.recentEvents), i = H(e, (e) => e.guild), a = (0, _.useRef)(/* @__PURE__ */ new Set()), o = (0, _.useRef)(!1), s = (0, _.useRef)(/* @__PURE__ */ new Set()), c = (0, _.useRef)(!1), l = (0, _.useRef)(/* @__PURE__ */ new Set()), [u, d] = (0, _.useState)([]), f = (e) => {
		if (e.length) {
			for (let t of e) {
				let e = setTimeout(() => {
					l.current.delete(e), d((e) => e.filter((e) => e.key !== t.key));
				}, vc);
				l.current.add(e);
			}
			d((t) => [...t, ...e].slice(-6));
		}
	};
	return (0, _.useEffect)(() => {
		if (!n) return;
		let e = La(t, r);
		if (!o.current) {
			for (let t of e) a.current.add(t.key);
			o.current = !0;
			return;
		}
		let i = e.filter((e) => !a.current.has(e.key));
		for (let e of i) a.current.add(e.key);
		a.current.size > yc && (a.current = new Set([...a.current].slice(-500))), f(i);
	}, [
		t,
		n,
		r
	]), (0, _.useEffect)(() => {
		if (!i) return;
		let e = (i.team || []).filter((e) => e?.latest?.status).map((e) => ({
			key: `guild:${e.id}:${e.latest.status}`,
			from: e.name,
			to: "du",
			text: e.latest.status,
			kind: "note"
		}));
		if (!c.current) {
			for (let t of e) s.current.add(t.key);
			c.current = !0;
			return;
		}
		let t = e.filter((e) => !s.current.has(e.key));
		for (let e of t) s.current.add(e.key);
		s.current.size > yc && (s.current = new Set([...s.current].slice(-500))), f(t);
	}, [i]), (0, _.useEffect)(() => () => {
		for (let e of l.current) clearTimeout(e);
		l.current.clear();
	}, []), /* @__PURE__ */ (0, U.jsx)("div", {
		className: "l4-letter-layer",
		"aria-hidden": "true",
		children: u.map((e) => /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "l4-letter is-" + e.kind,
			children: [
				/* @__PURE__ */ (0, U.jsx)("span", { className: "l4-letter-flap" }),
				/* @__PURE__ */ (0, U.jsxs)("span", {
					className: "l4-letter-route",
					children: [
						e.from,
						" ",
						/* @__PURE__ */ (0, U.jsx)("i", { children: "→" }),
						" ",
						e.to
					]
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "l4-letter-text",
					children: e.text
				})
			]
		}, e.key))
	});
}
// factory/web/TeamGrowth.jsx
function xc(e) {
	return (e?.skills || []).map((e) => e?.name).filter(Boolean).join(", ");
}
function Sc({ store: e }) {
	let t = H(e, (e) => e.guild), n = H(e, (e) => !!e.guildLoading), r = H(e, (e) => e.guildError || ""), i = t?.team || [], a = (0, _.useMemo)(() => Ne(i.map((e) => ({
		id: e.id,
		role: e.role,
		seat: e.slot
	}))), [i]), o = (e) => wt(a.get(e) || "runner"), s = Number(t?.pool?.total || t?.identities?.length || 0);
	return t ? /* @__PURE__ */ (0, U.jsxs)("details", {
		className: "l4-team-growth",
		children: [/* @__PURE__ */ (0, U.jsxs)("summary", { children: [
			"Team · ",
			i.length,
			" ",
			i.length === 1 ? "Figur" : "Figuren",
			s ? `, ${s} Plätze` : "",
			/* @__PURE__ */ (0, U.jsx)("span", { children: " · Erfahrung und Wege" })
		] }), /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "l4-tg-list",
			children: [
				i.length ? /* @__PURE__ */ (0, U.jsxs)("div", {
					className: "l4-tg-row is-guild l4-tg-head",
					"aria-hidden": "true",
					children: [
						/* @__PURE__ */ (0, U.jsx)("span", { children: "Person" }),
						/* @__PURE__ */ (0, U.jsx)("span", { children: "Lv" }),
						/* @__PURE__ */ (0, U.jsx)("span", { children: "EP" }),
						/* @__PURE__ */ (0, U.jsx)("span", { children: "Score" })
					]
				}) : null,
				i.map((e) => {
					let t = Math.round(Number(e.score || 0) * 100), n = ut(e.risk), r = [
						e.reason,
						xc(e) ? `Skills: ${xc(e)}` : "",
						e.latest?.status
					].filter(Boolean).join("\n");
					return /* @__PURE__ */ (0, U.jsxs)("div", {
						className: "l4-tg-row is-guild",
						title: r,
						children: [
							/* @__PURE__ */ (0, U.jsxs)("span", {
								className: "l4-tg-name",
								children: [o(e.id) ? /* @__PURE__ */ (0, U.jsx)("img", {
									className: "l4-tg-face",
									src: o(e.id),
									alt: "",
									width: 15,
									height: 15,
									loading: "lazy",
									decoding: "async"
								}) : /* @__PURE__ */ (0, U.jsx)("span", {
									className: "l4-tg-face is-glyph",
									"aria-hidden": "true",
									children: String(e.name || "?").slice(0, 1)
								}), /* @__PURE__ */ (0, U.jsxs)("span", {
									className: "l4-tg-id",
									children: [
										/* @__PURE__ */ (0, U.jsx)("b", { children: e.name }),
										/* @__PURE__ */ (0, U.jsx)("small", { children: e.roleLabel || e.role }),
										/* @__PURE__ */ (0, U.jsx)("small", {
											className: "l4-tg-risk",
											title: n.title,
											children: n.text
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, U.jsxs)("span", { children: ["Lv ", e.level || 1] }),
							/* @__PURE__ */ (0, U.jsxs)("span", { children: [e.xp || 0, " EP"] }),
							/* @__PURE__ */ (0, U.jsx)("em", {
								"aria-label": `Gilden-Score ${t} von 100`,
								title: `Gilden-Score ${t} von 100${e.reason ? " · " + e.reason : ""}`,
								children: t
							})
						]
					}, e.id);
				}),
				i.length ? null : /* @__PURE__ */ (0, U.jsx)("div", {
					className: "l4-tg-empty",
					children: "Kein Team gewählt. Unter „Modelle“ auswählen; die Gilde bildet daraus Identitäten."
				})
			]
		})]
	}) : !r && !n ? null : /* @__PURE__ */ (0, U.jsxs)("details", {
		className: "l4-team-growth",
		children: [/* @__PURE__ */ (0, U.jsxs)("summary", { children: ["Team · ", r ? "nicht lesbar" : "lädt …"] }), /* @__PURE__ */ (0, U.jsxs)("div", {
			className: "l4-tg-empty",
			children: [r ? `Gilde nicht lesbar: ${String(r).slice(0, 120)} ` : "Gilde lädt …", r ? /* @__PURE__ */ (0, U.jsx)("button", {
				type: "button",
				className: "sb-guild-pin",
				onClick: () => e.loadGuild?.(),
				children: "Erneut laden"
			}) : null]
		})]
	});
}
// factory/web/StageIsland.jsx
function Cc({ store: e }) {
	let t = H(e, (e) => e.status?.board || {}), n = t.delivered || 0, r = t.fetched || 0, i = t.seen || 0, a = t.done || 0;
	return !n && !r && !i && !a ? /* @__PURE__ */ (0, U.jsx)("div", {
		className: "legend",
		"aria-label": "Zustände der Zustellung",
		children: /* @__PURE__ */ (0, U.jsxs)("span", { children: [/* @__PURE__ */ (0, U.jsx)("i", { className: "open" }), "Noch keine Meldung unterwegs"] })
	}) : /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "legend",
		"aria-label": "Zustände der Zustellung",
		children: [
			n ? /* @__PURE__ */ (0, U.jsxs)("span", { children: [
				/* @__PURE__ */ (0, U.jsx)("i", { className: "open" }),
				"zugestellt ",
				/* @__PURE__ */ (0, U.jsx)("b", {
					id: "lg-delivered",
					children: n
				})
			] }) : null,
			r ? /* @__PURE__ */ (0, U.jsxs)("span", { children: [
				/* @__PURE__ */ (0, U.jsx)("i", { className: "fetched" }),
				"abgerufen ",
				/* @__PURE__ */ (0, U.jsx)("b", {
					id: "lg-fetched",
					children: r
				})
			] }) : null,
			i ? /* @__PURE__ */ (0, U.jsxs)("span", { children: [
				/* @__PURE__ */ (0, U.jsx)("i", { className: "seen" }),
				"gelesen ",
				/* @__PURE__ */ (0, U.jsx)("b", {
					id: "lg-seen",
					children: i
				})
			] }) : null,
			a ? /* @__PURE__ */ (0, U.jsxs)("span", { children: [
				/* @__PURE__ */ (0, U.jsx)("i", { className: "done" }),
				"geantwortet ",
				/* @__PURE__ */ (0, U.jsx)("b", {
					id: "lg-done",
					children: a
				})
			] }) : null
		]
	});
}
function wc({ store: e }) {
	let { jobs: t, runningJobs: n, recentEvents: r } = H(e, (e) => ({
		jobs: e.status?.jobs || [],
		runningJobs: e.status?.runningJobs || [],
		recentEvents: e.recentEvents || []
	})), i = n.length ? t.find((e) => e.id === n[0].id) || n[0] : t.find((e) => e.state === "running" || e.state === "waiting") || null, a = r.length ? r[r.length - 1] : null, o = i ? null : t.find((e) => e.state === "complete" || e.state === "failed"), s = !!i, c = i?.role || a?.role || o?.role || "", l = c ? vt(c) : null, u = String(a?.type || ""), d = i ? tn(i) : null, f = Ur({
		activeJob: i,
		latestEvent: a,
		recentCompleted: o,
		actorName: l?.name || c,
		phaseLabel: d?.label || "",
		taskShort: Xt((i || o)?.task, 34),
		nowMs: Date.now()
	}), p = f.tagText, m = u.startsWith("routing.") ? " is-warn" : s ? " is-live" : "", h = f.summary;
	return /* @__PURE__ */ (0, U.jsxs)("button", {
		type: "button",
		className: "live-activity-card" + (s ? " is-live" : ""),
		onClick: () => {
			i?.id ? e.openJobDossier(i.id).catch(() => {}) : o?.id ? e.openJobDossier(o.id).catch(() => {}) : e.setMonitorTab("trace");
		},
		title: h,
		children: [
			/* @__PURE__ */ (0, U.jsx)("span", {
				className: "la-orb",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, U.jsxs)("span", {
				className: "la-copy",
				children: [/* @__PURE__ */ (0, U.jsxs)("span", {
					className: "la-kicker",
					children: ["Live-Aktivität", /* @__PURE__ */ (0, U.jsx)("span", {
						className: "la-pill" + m,
						children: p
					})]
				}), /* @__PURE__ */ (0, U.jsx)("span", {
					className: "la-text",
					children: h
				})]
			}),
			/* @__PURE__ */ (0, U.jsxs)("span", {
				className: "la-bars",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, U.jsx)("i", {}),
					/* @__PURE__ */ (0, U.jsx)("i", {}),
					/* @__PURE__ */ (0, U.jsx)("i", {}),
					/* @__PURE__ */ (0, U.jsx)("i", {})
				]
			})
		]
	});
}
function Tc({ store: e }) {
	let { status: t, routing: n, board: r, connection: i, healthFilter: a } = H(e, (e) => ({
		status: e.status,
		routing: e.routing,
		board: e.board,
		connection: e.connection,
		healthFilter: e.healthFilter
	}), Je), o = Oo(t || {
		jobs: [],
		agents: []
	}, n || { keys: [] }, r || { threads: [] }, { connection: i }).swarmHealth;
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "swarm-health-card",
		id: "swarm-health-hud",
		"data-overall": o.overall,
		"aria-label": "Team-Status",
		children: [/* @__PURE__ */ (0, U.jsxs)("div", {
			className: "sh-head",
			children: [
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "sh-orb sh-" + o.overall,
					"aria-hidden": "true"
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "sh-title",
					children: "Team-Status"
				}),
				/* @__PURE__ */ (0, U.jsx)("span", {
					className: "sh-overall sh-" + o.overall,
					children: o.overallLabel
				}),
				a ? /* @__PURE__ */ (0, U.jsx)("button", {
					type: "button",
					className: "sh-filter-reset",
					onClick: () => e.setHealthFilter(a),
					title: "Hervorhebung zurücksetzen",
					children: "Alle"
				}) : null,
				/* @__PURE__ */ (0, U.jsxs)("span", {
					className: "sh-score",
					children: [o.score, "%"]
				})
			]
		}), /* @__PURE__ */ (0, U.jsx)("div", {
			className: "sh-states",
			role: "group",
			"aria-label": "Zustände der Gefährten",
			children: bo.map((t) => {
				let n = o.counts[t.id] || 0, r = a === t.id;
				return /* @__PURE__ */ (0, U.jsxs)("button", {
					type: "button",
					className: "sh-chip sh-state-" + t.id + (r ? " is-on" : "") + (n === 0 ? " is-empty" : ""),
					"aria-pressed": r,
					onClick: () => e.setHealthFilter(t.id),
					title: `${t.label}: ${n} Gefährte${n === 1 ? "" : "n"} (Klick zum Hervorheben)`,
					children: [
						/* @__PURE__ */ (0, U.jsx)("span", {
							className: "sh-pulse-dot sh-state-" + t.id,
							"aria-hidden": "true"
						}),
						/* @__PURE__ */ (0, U.jsx)("span", {
							className: "sh-chip-label",
							children: t.label
						}),
						/* @__PURE__ */ (0, U.jsx)("b", {
							className: "sh-chip-count",
							children: n
						})
					]
				}, t.id);
			})
		})]
	});
}
function Ec({ store: e }) {
	let { progression: t, teamSlots: n } = H(e, (e) => ({
		progression: e.progression,
		teamSlots: e.teamSlots
	}), Je), r = na(t, n), i = {
		calibrated_baseline: {
			label: "Basis: Geeicht",
			title: "Geeichte Baseline aktiv"
		},
		default_baseline: {
			label: "Basis: lokal",
			title: "Lokale Baseline aktiv"
		}
	}[r.calibrationBasis] || {
		label: "Basis: ohne Angabe",
		title: "Keine Basis gemeldet"
	}, a = i.label;
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		className: "stage-skill-hud",
		id: "swarm-skill-hud",
		title: `Schwellen: ${(r.thresholds || []).join(" / ")} · ${i.title}`,
		children: [
			/* @__PURE__ */ (0, U.jsx)("span", {
				className: "baseline-pill",
				children: a
			}),
			/* @__PURE__ */ (0, U.jsxs)("span", { children: ["Talente ", /* @__PURE__ */ (0, U.jsx)("b", { children: r.skillsCount })] }),
			/* @__PURE__ */ (0, U.jsxs)("span", { children: ["⚡ Meisterkräfte ", /* @__PURE__ */ (0, U.jsx)("b", { children: r.secretPowers })] }),
			r.xpPenalties > 0 || r.redemptionBonuses > 0 ? /* @__PURE__ */ (0, U.jsxs)("span", { children: [
				r.xpPenalties > 0 ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: ["−EP ", /* @__PURE__ */ (0, U.jsx)("b", { children: r.xpPenalties })] }) : null,
				r.xpPenalties > 0 && r.redemptionBonuses > 0 ? " · " : null,
				r.redemptionBonuses > 0 ? /* @__PURE__ */ (0, U.jsxs)(U.Fragment, { children: ["+Bonus ", /* @__PURE__ */ (0, U.jsx)("b", { children: r.redemptionBonuses })] }) : null
			] }) : null,
			r.fusionReadyAgents > 0 ? /* @__PURE__ */ (0, U.jsxs)("span", {
				className: "is-fuse-hot",
				children: [
					"⚡ ",
					/* @__PURE__ */ (0, U.jsx)("b", { children: r.fusionReadyAgents }),
					" verschmelzbar"
				]
			}) : null
		]
	});
}
function Dc({ store: e, stages: t, stageView: n }) {
	return /* @__PURE__ */ (0, U.jsx)("div", {
		className: "stage-view-switch",
		role: "tablist",
		"aria-label": "Bühnenansicht",
		children: t.map((t) => /* @__PURE__ */ (0, U.jsx)("button", {
			type: "button",
			id: "stage-view-" + t.id,
			role: "tab",
			"aria-selected": n === t.id,
			className: "stage-view-btn" + (n === t.id ? " on" : ""),
			onClick: () => e.setStageView?.(t.id),
			children: t.label
		}, t.id))
	});
}
function Oc({ store: e, stageBridge: t, stages: n = [], focus: r = !1, onToggleFocus: i }) {
	let a = H(e, (e) => e.stageView || "swarm"), [o, s] = (0, _.useState)(!1), [c, l] = (0, _.useState)([]);
	(0, _.useEffect)(() => {
		let e = (e) => {
			e?.detail && l((t) => [...t.slice(-15), e.detail]);
		};
		return window.addEventListener("factory:stage-step", e), () => window.removeEventListener("factory:stage-step", e);
	}, []);
	let u = (0, _.useMemo)(() => n.find((e) => e.id === a) || n[0] || null, [n, a]);
	return (0, _.useEffect)(() => {
		a !== "swarm" && t?.setPointerTarget?.(null);
	}, [a, t]), /* @__PURE__ */ (0, U.jsxs)("section", {
		className: "panel net" + (a === "bureau" ? " is-bureau" : ""),
		id: "p-net",
		children: [
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "phead stage-hud",
				children: [
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "stage-hud-left",
						children: [/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "stage-title-pill",
							children: [/* @__PURE__ */ (0, U.jsx)("span", {
								className: "stage-title-dot",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, U.jsx)("h2", { children: u?.label === "Routing" ? "Routing" : "Bühne" })]
						}), /* @__PURE__ */ (0, U.jsx)(Dc, {
							store: e,
							stages: n,
							stageView: a
						})]
					}),
					a === "swarm" ? /* @__PURE__ */ (0, U.jsx)(Cc, { store: e }) : null,
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "stage-hud-right",
						children: [/* @__PURE__ */ (0, U.jsxs)("div", {
							className: "pact",
							children: [
								/* @__PURE__ */ (0, U.jsx)("button", {
									className: "ghost",
									id: "guild-open",
									type: "button",
									title: "Gilden-Halle: fünf Perspektiven; fehlende Motive sind als Platzhalter markiert",
									onClick: () => s(!0),
									children: "Halle"
								}),
								/* @__PURE__ */ (0, U.jsx)("button", {
									className: "ghost focus-toggle" + (r ? " on" : ""),
									id: "focus-toggle",
									type: "button",
									"aria-pressed": r,
									title: "Fokus: nur die Bühne, Register und Monitor treten zurück (F)",
									onClick: i,
									children: "Fokus"
								}),
								/* @__PURE__ */ (0, U.jsx)("button", {
									className: "ghost",
									id: "config",
									type: "button",
									title: "Modelle: Provider, Modelle und Schlüssel konfigurieren",
									onClick: () => e.openConfigDossier(null, "config").catch((t) => e.showToast("Modelle nicht lesbar: " + t.message)),
									children: "Modelle"
								}),
								/* @__PURE__ */ (0, U.jsx)("button", {
									className: "ghost",
									id: "hist",
									type: "button",
									title: "Verlauf: Chronik der Läufe",
									onClick: () => e.openHistoryDossier("hist").catch((t) => e.showToast("Verlauf nicht lesbar: " + t.message)),
									children: "Verlauf"
								}),
								/* @__PURE__ */ (0, U.jsx)("button", {
									className: "ghost",
									id: "perf-open",
									type: "button",
									title: "Leistung und Qualitätsstufen",
									onClick: () => e.openPerfDossier("perf-open"),
									children: "Leistung"
								}),
								/* @__PURE__ */ (0, U.jsx)("button", {
									className: "ghost",
									id: "idle-dialog-open",
									type: "button",
									title: "Eine Figur ansprechen: sie antwortet aus ihrer Rolle",
									onClick: () => e.triggerIdleDialog(),
									children: "Plaudern"
								})
							]
						}), /* @__PURE__ */ (0, U.jsx)("span", {
							className: "hint",
							children: /* @__PURE__ */ (0, U.jsx)("span", {
								id: "net-hint",
								children: "bereit"
							})
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, U.jsxs)("div", {
				className: "netwrap",
				children: [
					u ? u.mount({
						store: e,
						stageBridge: t,
						schedulerSteps: c
					}) : null,
					a === "swarm" ? /* @__PURE__ */ (0, U.jsx)(bc, { store: e }) : null,
					a === "swarm" ? /* @__PURE__ */ (0, U.jsx)(lc, { store: e }) : null
				]
			}),
			a === "swarm" ? /* @__PURE__ */ (0, U.jsxs)("div", {
				className: "stage-bottom-hud",
				children: [
					/* @__PURE__ */ (0, U.jsxs)("div", {
						className: "stage-bottom-meta",
						children: [/* @__PURE__ */ (0, U.jsx)(wc, { store: e }), /* @__PURE__ */ (0, U.jsx)(Ec, { store: e })]
					}),
					/* @__PURE__ */ (0, U.jsx)(Tc, { store: e }),
					/* @__PURE__ */ (0, U.jsx)(Sc, { store: e })
				]
			}) : null,
			/* @__PURE__ */ (0, U.jsx)(_c, {
				store: e,
				open: o,
				onClose: () => s(!1)
			})
		]
	});
}
// factory/web/App.jsx
function kc({ store: e, stageBridge: t }) {
	let n = (0, _.useMemo)(() => ic(), []), [r, i] = (0, _.useState)(!1), a = (0, _.useCallback)(() => i((e) => !e), []), { activeRailTab: o, activeMonitorTab: s, stageView: c } = H(e, e.selectors.layout), l = H(e, (e) => ({
		openPings: e.status?.board?.pings || 0,
		jobsTotal: (e.status?.jobs || []).length,
		liveCount: (e.status?.runningJobs || []).length
	})), u = n.list("rail"), d = n.list("monitor"), f = n.list("stage"), p = n.first("topbar"), m = n.first("sidebar");
	(0, _.useEffect)(() => {
		let t = () => {
			let e = 0, t = () => {
				let n = document.getElementById("task");
				n && (n.focus(), document.activeElement === n) || e++ < 12 && requestAnimationFrame(t);
			};
			requestAnimationFrame(t);
		}, n = (n) => {
			n.target.matches?.("input, textarea, select") || n.target?.isContentEditable ? n.key === "Escape" && !e.closeReleaseModal() && n.target.blur() : n.metaKey || n.ctrlKey || n.altKey || (n.key === "/" ? (n.preventDefault(), t()) : n.key === "c" ? (n.preventDefault(), e.setRailTab("chat"), t()) : n.key === "Escape" ? (i(!1), e.closeDrawer(), e.closeReleaseModal()) : n.key === "f" ? (n.preventDefault(), a()) : n.key === "r" ? e.refreshAll().catch(() => {}) : n.key === "p" ? document.getElementById("pause")?.click() : n.key === "1" ? (e.setStageView?.("swarm"), requestAnimationFrame(() => document.getElementById("p-net")?.scrollIntoView({ block: "start" }))) : n.key === "2" ? (e.setMonitorTab("ledger"), requestAnimationFrame(() => document.getElementById("p-ledger")?.scrollIntoView({ block: "start" }))) : n.key === "3" ? (e.setRailTab("mission"), requestAnimationFrame(() => document.getElementById("p-board")?.scrollIntoView({ block: "start" }))) : n.key === "4" ? (e.setMonitorTab("trace"), requestAnimationFrame(() => document.getElementById("p-trace")?.scrollIntoView({ block: "start" }))) : n.key === "5" && (e.setStageView?.("router"), requestAnimationFrame(() => document.getElementById("p-net")?.scrollIntoView({ block: "start" }))));
		};
		return document.addEventListener("keydown", n), () => {
			document.removeEventListener("keydown", n);
		};
	}, [e, a]);
	let h = (e) => {
		let t = e.badge ? e.badge(l) : 0;
		return t ? `${e.label} · ${t}` : e.label;
	};
	return /* @__PURE__ */ (0, U.jsxs)("div", {
		id: "l4-root",
		"data-focus": r ? "on" : "off",
		"data-stage": c,
		children: [
			/* @__PURE__ */ (0, U.jsx)("a", {
				className: "skip",
				href: "#p-net",
				children: "zum Schwarm springen"
			}),
			p ? p.mount({ store: e }) : null,
			/* @__PURE__ */ (0, U.jsxs)("main", { children: [
				m ? m.mount({ store: e }) : null,
				/* @__PURE__ */ (0, U.jsx)(Oc, {
					store: e,
					stageBridge: t,
					stages: f,
					focus: r,
					onToggleFocus: a
				}),
				/* @__PURE__ */ (0, U.jsxs)("div", {
					className: "workspace-rail",
					"aria-label": "Arbeitsbereich",
					children: [
						/* @__PURE__ */ (0, U.jsx)("div", {
							className: "rail-nav",
							role: "tablist",
							"aria-label": "Ansichten",
							children: u.map((t) => /* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								role: "tab",
								"aria-selected": o === t.id,
								className: "rail-tab" + (o === t.id ? " on" : ""),
								onClick: () => e.setRailTab(t.id),
								children: h(t)
							}, t.id))
						}),
						u.filter((e) => e.subnav).map((t) => /* @__PURE__ */ (0, U.jsx)("div", {
							className: "monitor-subnav",
							role: "tablist",
							"aria-label": "Monitor-Unteransichten",
							hidden: o !== t.id,
							children: d.map((t) => /* @__PURE__ */ (0, U.jsx)("button", {
								type: "button",
								className: "monitor-subtab" + (s === t.id ? " on" : ""),
								onClick: () => e.setMonitorTab(t.id),
								children: t.label
							}, t.id))
						}, t.id)),
						u.map((n) => /* @__PURE__ */ (0, U.jsxs)("div", {
							className: "rail-pane rail-pane-" + (n.pane || "full") + (o === n.id ? "" : " is-hidden"),
							children: [n.mount ? n.mount({
								store: e,
								stageBridge: t
							}) : null, n.pane === "monitor" ? d.map((n) => /* @__PURE__ */ (0, U.jsx)("div", {
								className: "monitor-pane" + (s === n.id ? "" : " is-hidden"),
								children: n.mount({
									store: e,
									stageBridge: t
								})
							}, n.id)) : null]
						}, n.id))
					]
				})
			] }),
			/* @__PURE__ */ (0, U.jsxs)("nav", {
				className: "tabs",
				"aria-label": "Bereiche",
				style: {
					position: "sticky",
					bottom: 0,
					background: "var(--bg-dock)",
					zIndex: 30
				},
				children: [
					/* @__PURE__ */ (0, U.jsx)("a", {
						href: "#p-net",
						onClick: () => e.setStageView?.("swarm"),
						children: "Schwarm"
					}),
					/* @__PURE__ */ (0, U.jsx)("a", {
						href: "#p-orch-chat",
						onClick: () => e.setRailTab("chat"),
						children: "Chat"
					}),
					/* @__PURE__ */ (0, U.jsx)("a", {
						href: "#p-ledger",
						onClick: () => e.setMonitorTab("ledger"),
						children: "Vorgänge"
					}),
					/* @__PURE__ */ (0, U.jsx)("a", {
						href: "#p-board",
						onClick: () => e.setRailTab("mission"),
						children: "Forum"
					}),
					/* @__PURE__ */ (0, U.jsx)("a", {
						href: "#p-trace",
						onClick: () => e.setMonitorTab("trace"),
						children: "Strom"
					}),
					/* @__PURE__ */ (0, U.jsx)("a", {
						href: "#p-net",
						onClick: () => e.setStageView?.("router"),
						children: "Routing"
					})
				]
			}),
			n.list("overlay").map((n) => /* @__PURE__ */ (0, U.jsx)(_.Fragment, { children: n.mount({
				store: e,
				stageBridge: t
			}) }, n.id))
		]
	});
}
// factory/web/main.jsx
var Ac = null;
function jc(e, { store: t, stageBridge: n }) {
	if (!e) throw Error("Mount-Container fehlt");
	if (Ac) try {
		Ac.unmount();
	} catch {}
	return e.innerHTML = "", Ac = (0, v.createRoot)(e), Ac.render(/* @__PURE__ */ (0, U.jsx)(kc, {
		store: t,
		stageBridge: n
	})), { unmount: () => {
		try {
			Ac?.unmount();
		} catch {}
		Ac = null;
	} };
}
export { kc as App, jc as mountL4App };
