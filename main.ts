//usr/bin/env deno --watch-hmr --allow-all --no-check main.ts "$@" "$0"

import { match, P } from "npm:ts-pattern";


// We don't need the first call to `@` (which runs at the end of the outer scope and then recurses backward to find the flow).
// We don't need that b/c it is the bootstrap point. When the inside and outside world are bridged together.
// I'm considering doing that by explicitly having a `main` function, but that doesn't really feel in the concatenative spirit tbh
// Actually nvm that is so much easier to think about lol
// .....
// wait... even variable assignment isn't a primitive... fuck.
// Actually nvm, this (without a main function) should be fine b/c the Vau calculus forces you to always indicate where you are going next b/c of how applicative combiners work.

// christ do I need to explicitly evaluate all of these? That would actually sorta suck
// hmm... https://www.uiua.org/docs/combinators
// .... thinking.... based on the combinators there only semi-explicitly forming the evaluation graphs...
// And also how in vau calculus, the way that lambdas are setup causes the `eval` to keep shmooving along.

const samples = [
  `
1
(2 3)

`,
  `
1 2 dup dup + + +
log
`,
  `
(1 2)@ ; Push to the stack
+
`,
  `
1 :x
2 :y
(
  x y +
  ; pull from env
); don't nee
`,
  `
(
1:x
2:y
)@ ; push to env
`,
  `
1
2
+ ; This doesn't actually eval yet. We haven't called "@".
; This means that we don't need to quote everything when we are doing higher order functions at the cost of explicit evaluation. I think I'm fine with this?
(3 4 +):x;test
; Okay, so on the one hand it is maybe fucked that "4 +" means something different from
; "4+", but in fairness, 6 7 means something different from 67
; On the other hand it is annoying, but then parsing becomes more confusing. Like, what if you have "1::x"? Do you want it to split on each ":"?
; I think I'm gonna just not worry about it rn
@ :z
`,
  `
1:x@
`,
];

const dbg = console.log;

type Tok =
  | { typ: "ScopeOpen" }
  | { typ: "ScopeClse" }
  // HAHAHA I just realized that numbers don't need to be primitives either. They can also use free-variable-upward-penetration and the way they work can also be interpreted from above.
  // Wait.... SAME FUCKIN THING FOR STRINGS BWAHAHAHAAAAAAAAAAAAAAAAAAAAAA
  // ...
  // I'm realizing that technically `IntoVar` also could be? thaaaaaaaaat's very weird but I guess it should work?
  | { typ: "FromEnv"; val: string }
  // This means that we can serialize and keep comments :3
  | { typ: "Comment"; val: string };

function lexer(str: string) {
  let chr;
  let cursor = 0;
  const toks = [];
  // Lot of the parsing logic I yoinked from `https://dev.to/hetarth02/i-made-my-own-json-parser-4902`

  while (cursor < str.length) {
    chr = str[cursor];
    if (chr === "@") {
      toks.push({ typ: "FromEnv", val: "@" });
      cursor++;
      continue;
	}
    if (chr === "(") {
      toks.push({ typ: "ScopeOpen" });
      cursor++;
      continue;
    }
    if (chr === ")") {
      toks.push({ typ: "ScopeClse" });
      cursor++;
      continue;
    }
    if (chr === ";") {
      chr = str[++cursor];
      let comment = "";
      // I think there is some carriage-return bullshit but I don't care.
      while (/[^\n]/.test(chr)) {
        comment += chr;
        chr = str[++cursor];
      }
      toks.push({ typ: "Comment", val: comment });

      continue;
    }
	if(/\s/.test(chr)) {
      cursor++;
      continue;
	}
    if (chr === "\"") {
      cursor++;

      chr = str[cursor];
      let val = "";
      // I think there is some carriage-return bullshit but I don't care.
      while (chr != "\"") {
		if(chr === undefined) {
		    throw new Error("Could not find end of string.")
		}
        val += chr;
        chr = str[++cursor];
      }
	  cursor++
      toks.push({ typ: "FromEnv", val });

      continue;
    }
    {
      // Realizing that it's actually quite difficult to make syntax errors in the language lol. Things will usually just get parsed as a variable name.
      let val = "";
      // Turns out the `regex.test(undefined)` returns `true` for some fucking reason
      while ((chr !== undefined) && (val.length == 0 || chr != ":")&& /[^;()@\s]/.test(chr)) {
        val += chr;
        chr = str[++cursor];
      }
      toks.push({ typ: "FromEnv", val });
    }
  }

  return toks;
}

const rec_ind = (arr, pth) => pth.reduce((acc, idx) => acc?.[idx], arr);
const rec_ind_mut = (arr, pth, val) => {
  const parnet = rec_ind(arr, pth.slice(0, -1));
  // Autovivification(? is that the right term?) can actually be nice sometimes.
  parnet[pth.at(-1)] = val;
  return arr;
};

// Although the lexer was similar to the JSON example,
// this is quite different b/c it is closer to being statement oriented.
function parser(toks) {
  // dbg(toks)
  // I feel like I could do something fucked and have this not even fully parse correctly. Like allowing programs that are just `123 abc (`.
  // This sort of goes with the concatenative theme, but Iiii'm gonna not worry about that rn
  const ast = [];
  // cursor for location in the AST
  const cursor = [0];
  for (const tok of toks) {
    match(tok)
      .with({ typ: "ScopeOpen" }, () => {
        cursor.push(0);
        ast.push([]);
      })
      .with({ typ: "ScopeClse" }, () => {
        cursor.pop();
        cursor[cursor.length - 1]++;
      })
      .with(
        P.select({ typ: P.union("FromEnv", "Comment"), val: P.string }),
        (e) => {
          rec_ind_mut(ast, cursor, e);
          cursor[cursor.length - 1]++;
        },
      )
      .exhaustive();
    // dbg(cursor)
  }
  return ast;
}

function remove_comments(ast) {
  const exprs = [];
  for (const expr of ast) {
    // no, of course you can't use `typeof` for this. What are you? Stupid?
    if (Array.isArray(expr)) {
      exprs.push(expr);
      continue;
    }
    if (expr.typ) {
      exprs.push(expr.val);
    }
  }
  return exprs;
}

// Oh right the environment references form a fuuuuckinnnnnn graph.
// Mutual recursion baybeeee
// I don't *think* that there is ever a question of "what direction is upward" though so fvup shouldn't loop forever. I think.
// Yeah... I think even though `env` can form loops, the frames are just a tree. I think... For now (when continuations are used shit gets more complicated but I'm gonna not worry about that rn)

interface Frame {
  parnet: Frame;
  // This may not even be necessary but I think it will make debugging a lot easier I think.
  // Though cleanup gets more complicated. Something something FinalizationRegistry and WeakRef. idk I'm not gonna worry about that rn. Especially since this is mostly just for debugging :p
  childs: Array<Frame>;
  // Handily this also works for things that simply implement the necessary methods
  stk: Array;
  env: Map;
}

// using the word "alloc" just to feel like a real programmer
function alloc_frame(parnet) {
  let frame = {
    parnet,
    childs: [],
    stk: [],
    env: new Map(),
  };
  parnet.childs.push(frame);
  return frame;
}

// At the top level frame, we bridge to the outside world
const bridge = {
  get parnet() {
    throw new Error(
      "The bridge does not have a parnet. Presumably you were digging through the flesh of frames and found no appropriate host. Ah vvell. I'm sure you'll find something to infest later.",
    );
  },
  childs: [],
  stk: [],
  env: new (class extends Map {
    get(nam) {
      if (/^\d+$/.test(nam)) {
        // Hmm... I'm pushing shit onto the stack here when I have digits.
        // And I'm not explicitly call "eval". I need to talk more with others and think about this
        return Number(nam);
      }
      // https://dev.to/xowap/the-string-matching-regex-explained-step-by-step-4lkp
      if (/"(([^\0-\x19"\\]|\\[^\0-\x19])*)"/.test(nam)) {
        return nam;
      }
      return super.get(nam) ?? nam;
    }
    // If any of the values are "undefined" then you fall over and die. So erm. Don't do that.
    has(nam) {
      return this.get(nam) !== undefined;
      // return super.get(nam)
    }
    // // This will probably change later due to linearity
    // set(key, val) {
    //   return super.set(key, val);
    // }
  })(
    Object.entries({
      // This looks like a Python tuple, but it is actually the `comma operator` and it just returns the last thing here.
      log: (a) => (console.log(a), []),
      "+": (a, b) => [ a + b ],
      "*": (a, b) => [ a * b ],
      "-": (a, b) => [ a - b ],
      "sqrt": (a) => [ Math.sqrt(a) ],
      // Inside the world we cannot copy. We must ask the runtime to do this. And crucially, depending on the resource type, the runtime might say no.
      // Notably the language doesn't yet have
      // - any notion of types
      // - any way to specify (non)linearity
      dup: (a) => [a, a],
    }),
  ),
} satisfies Frame;

// ya know, I was thinking that `bridge` would be a special case with how it does shit like intercepting what an "integer" means. But then I realized that other frames can in fact also do that lol.
// Oh right. This allows us to do OOP lol. (yoinking from the `plan.typ`)
// ------------------
// Recently had the funny thought that the usage of the builder pattern is kind of like piping [with the namespace of the object wherein handlers are setup specifically] and then I realized that JS's `with` is literally exactly that lol

// ```
// obj
// .abc(1)
// .defg(2)
// .hij(3,4)
// .klm(5)
//
// pipe(obj
//   OBJ_abc(1),
//   OBJ_defg(2),
//   OBJ_hij(3,4),
//   OBJ_klm(5),
// )

// with (obj) {
// 	abc
// 	defg
// 	hij
// 	klm
// }
// ```
// it's like taking all of the properties of the object and putting them in the local environment. Another example is

// ```js
// let a, x, y;
// const r = 10;

// with (Math) {
//   a = PI * r * r;
//   x = r * cos(PI);
//   y = r * sin(PI / 2);
// }
// ```
// which looks cursed, but is equivalent to like
// ```js

// let a, x, y;
// const r = 10;
// {
//   let {cos, sin, ...} = Math
//   a = PI * r * r;
//   x = r * cos(PI);
//   y = r * sin(PI / 2);
// }
// ```
// ------------------

// TODO: both stack and env
// Free variable upward penetration. (fvup)
function fvup(exp, starting_frame) {
  let cursor = starting_frame;
  while (cursor !== null) {
	// console.log("looking " + exp + " up in the env")
    if (cursor.env.has(exp)) {
      return cursor.env.get(exp);
    } else {
		cursor = cursor.parnet;
	}
  }
}

// recursion would actually kinda suck here b/c we couldn't as easily look upward with that. So instead we explicitly handle the frames here I think
function interp(ast) {

	// console.log("interp")
  // One might assume that we recursively descend into the procedures and evalute them, but one would be incorrect to think that. For the same reason that defining a function with a body is quite a seperate thing from running it.
  var ast = remove_comments(ast);
  // I'm hacking the main frame type-shit
  // It is in fact the "main" frame. Because it is the "frame" for "main"
  for (const exp of ast) {
    // Even something like a number is an operation because it is a thing that changes the stack.
	if (exp == "@") {
		// console.log("at")

		let fun = main_frame.stk.splice(0, 1)[0];
		if(typeof fun != "function") {
			interp(fun)
			// throw new Error(fun + " is not a function. Type is ")
		} else {
		let args = main_frame.stk.splice(0, fun.length);
		let output = fun(...args.reverse());
		main_frame.stk.unshift(...output);
		}

	} else if(exp[0] == ":") {
		main_frame.env.set(
			exp.slice(1),
			main_frame.stk.shift()
		)
	} else {
		let op = fvup(exp, main_frame);
		main_frame.stk.unshift(op);
	}


    // let [args, remaining] = [
    //   main_frame.stk.slice(0, op.length),
    //   main_frame.stk.slice(op.length)
    // ];
    // `.splice` works mutably. So we take stuff out of the stack
    // let args = main_frame.stk.splice(0, op.length);
    // let output = op(...args);
    // Turns out unshift returns the new stack_len. That prooobably isn't useful?
  }
  // console.log(main_frame)
}

const pipe = (x, ...fns) => fns.reduce((v, f) => f(v), x);

// const sample = samples[1]
// pipe(sample, lexer, parser, interp)

var main_frame = alloc_frame(bridge);
while(true) {
	main_frame.stk = []

	let input = "";
	let input_line = prompt(">");
	while("" != input_line) {
		if (input_line == null) {
			Deno.exit()
		}
		input+=input_line + "\n";
		input_line = prompt(".");
	}

	try {
		interp(pipe(input, lexer, parser))

		if(main_frame.stk.length != 0) {
		  console.log(main_frame.stk[0]);
		}
		// pipe(sample, lexer, parser, dbg)
	} catch(err) {
		// console.log("?")
		console.log(err.message); break
	}
}

// samples.forEach((sample) => pipe(sample, lexer, parser, interp));
// pipe(sample, lexer, parser, dbg)
// pipe(sample, lexer, parser)
