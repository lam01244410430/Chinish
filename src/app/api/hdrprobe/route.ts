export async function GET(req: Request) {
  return Response.json({
    xff: req.headers.get("x-forwarded-for"),
    realIp: req.headers.get("x-real-ip"),
  });
}
