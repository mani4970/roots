import { fileURLToPath } from "node:url";
const root=fileURLToPath(new URL("../../",import.meta.url));
export default {
  outputFileTracingRoot: root,
  images:{unoptimized:true},
  experimental:{cpus:1,externalDir:true},
  async headers(){return [{source:"/:path*",headers:[
    {key:"X-Robots-Tag",value:"noindex, nofollow"},
    {key:"Content-Security-Policy",value:"connect-src 'self' ws: wss:; img-src 'self' data: blob:; frame-src 'none'; object-src 'none'; base-uri 'self'"},
  ]}];},
};
