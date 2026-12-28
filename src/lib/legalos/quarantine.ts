// Only recognise the two explicit database outcomes. Access failures,
// conflicts and transport errors must still use the normal failure path.
export function quarantineResult(error: { code: string; message: string } | null) {
  if (error?.code !== "P0001") return null;
  if (error.message === "Security scan pending. Check release again later.") return "pending";
  if (error.message === "Security scan blocked this file. Contact your administrator.")
    return "blocked";
  return null;
}

export function releaseNotice(state: "pending" | "blocked" | null) {
  if (state === "blocked") return "File blocked by security checks. Contact your administrator.";
  if (state === "pending")
    return "Awaiting security scan. Open the document’s version history and check release later.";
  return null;
}
