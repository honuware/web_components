// The administrator's side of a site's fonts: GET / PUT /api/manage/site_fonts
// and the font files at /api/manage/site_font_face. The server sends every
// value in these rows as a string, ids and numbers included.

/** A font service: where downloaded families come from. */
export interface SiteFontSourceAdmin {
  /** Absent until it's saved. */
  id?: string;
  /** What a family refers to it by. */
  source_key: string;
  display_name: string;
  /** Must be https. */
  base_url: string;
  /** Added to every address built from it, such as `display=swap`. */
  query_suffix: string;
  /** One `url|crossorigin` per line, such as `https://fonts.gstatic.com|true`. */
  preconnect_lines: string;
}

/** One uploaded font file. The server reads its format from the file itself. */
export interface SiteFontFaceAdmin {
  id: string;
  weight: string;
  style: string;
  format: string;
}

export type SiteFontSourceKind = 'cdn' | 'uploaded' | 'system';

export interface SiteFontFamilyAdmin {
  /** Absent until it's saved. */
  id?: string;
  family: string;
  /** What shows until the font arrives. Required. */
  fallback: string;
  source_kind: SiteFontSourceKind;
  /** `cdn` only: the {@link SiteFontSourceAdmin.source_key} it comes from. */
  source_key?: string;
  /** `cdn` only: the same source, by row id. */
  font_source_id?: string;
  /** `cdn` only: the family and weights, as the service writes them. */
  spec?: string;
  ordinal?: string;
  /** `uploaded` only. Read here; added and removed one file at a time. */
  faces?: SiteFontFaceAdmin[];
}

export interface SiteFontsAdmin {
  sources: SiteFontSourceAdmin[];
  families: SiteFontFamilyAdmin[];
  /** The largest font file the server takes. */
  max_face_bytes: number;
}

/**
 * Every source and family the site should have: one left out is removed. The
 * server matches families by name, so a renamed family is a new one, without
 * the old one's files.
 */
export interface SiteFontsSaveRequest {
  sources: SiteFontSourceAdmin[];
  families: SiteFontFamilyAdmin[];
}

export interface SiteFontsSaveResponse {
  sources: number;
  families: number;
}

export interface SiteFontFaceUploadResponse {
  id: number;
  format: string;
  weight: number;
  style: string;
}
