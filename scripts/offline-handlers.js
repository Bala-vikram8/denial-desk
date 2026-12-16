// Exercise real handler bodies and Zod validators offline. Only the framework
// registration and the already-authenticated context are substituted here.
export async function loadHandlers(fixtureDate) {
  const { registerHooks } = await import("node:module");
  const shim =
    "data:text/javascript," +
    encodeURIComponent(`
 export const requireUser = Symbol("requireUser");
 export const setResponseStatus = () => {};
 export function createServerFn(){
   let schema, protectedRoute=false;
   return {
     middleware(list){protectedRoute=list.includes(requireUser);return this;},
     validator(s){schema=s;return this;},
     handler(fn){return async (context,data)=>{
       if(!protectedRoute) throw new Error("Missing auth middleware");
       return fn({context,data:schema?schema.parse(data):data});
     }}
   };
 }`);
  const hook = registerHooks({
    resolve(name, context, next) {
      if (fixtureDate && name === "./sdk.js") {
        const real = new URL("../src/lib/sdk.js", import.meta.url).href;
        return {
          url:
            "data:text/javascript," +
            encodeURIComponent(
              `export * from "${real}"; export const todayIso = () => ${JSON.stringify(fixtureDate)};`,
            ),
          shortCircuit: true,
        };
      }
      if (["@tanstack/react-start", "@tanstack/react-start/server", "@/lib/auth-middleware"].includes(name))
        return { url: shim, shortCircuit: true };
      return next(
        name.startsWith("@/lib/") ? new URL("../src/" + name.slice(2) + ".js", import.meta.url).href : name,
        context,
      );
    },
  });
  try {
    return await import("../src/lib/server-fns.js");
  } finally {
    hook.deregister();
  }
}
