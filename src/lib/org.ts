/**
 * Vocabulario del panel para escuelas y ligas registradas anteriormente.
 */

export type OrgKind = "academy" | "league";

export type OrgVocab = {
  kind: OrgKind;
  /** "escuela" / "liga" */
  noun: string;
  /** "Escuela" / "Liga" (capitalizado) */
  Noun: string;
  /** Etiqueta del portal de administración. */
  portalLabel: string;
  /** Etiqueta de la sección de ajustes ("Mi escuela" / "Mi liga"). */
  settingsLabel: string;
};

const ACADEMY: OrgVocab = {
  kind: "academy",
  noun: "escuela",
  Noun: "Escuela",
  portalLabel: "Administración",
  settingsLabel: "Mi escuela",
};

const LEAGUE: OrgVocab = {
  kind: "league",
  noun: "liga",
  Noun: "Liga",
  portalLabel: "Administración",
  settingsLabel: "Mi liga",
};

export function orgVocab(kind: OrgKind | string | null | undefined): OrgVocab {
  return kind === "league" ? LEAGUE : ACADEMY;
}

export function isOrgKind(value: unknown): value is OrgKind {
  return value === "academy" || value === "league";
}
