export async function getAuthHeaders(
  getIdToken: () => Promise<string>,
  includeJsonContentType = false,
): Promise<Record<string, string>> {
  const token = await getIdToken();
  if (!token) {
    throw new Error('Authentication required');
  }

  return {
    Authorization: `Bearer ${token}`,
    ...(includeJsonContentType ? { 'Content-Type': 'application/json' } : {}),
  };
}
