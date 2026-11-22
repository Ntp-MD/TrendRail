export async function ensureOk(response: Response): Promise<void> {
  if (!response.ok) {
    throw new Error(`supabase ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
}
