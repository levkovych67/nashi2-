/**
 * The page's title and description in the document head. React 19 hoists `<title>` and `<meta>` there, in front of the
 * server's own tags, so `document.title` follows the client even before the handover drops those (installSeoHandover).
 */
export function PageHead({ title, description, noindex }: { title: string; description?: string | null; noindex?: boolean }) {
  return (
    <>
      <title>{title}</title>
      {description && <meta name="description" content={description} />}
      {noindex && <meta name="robots" content="noindex" />}
    </>
  )
}
