/**
 * Item roles on a product or course (backend docs/features/item-roles.md).
 *
 * The creator is the Owner; everyone else on the team holds one of four
 * roles: Co-seller / Co-instructor, Editor, Buyers and gifts / Learners and
 * gifts, Viewer. `PRODUCT_ROLE_CAPS` mirrors the backend's map in
 * services/core/src/shared/roles/itemRoles.ts so the panel can say what a
 * role changes the moment it is picked. The server stays the authority.
 */
import type { ItemRoleOption } from "@cobuntu/management-ui-shared";

export type ProductItemRole = "OWNER" | "CO_HOST" | "EDITOR" | "PEOPLE" | "VIEWER";
export type AssignableProductRole = Exclude<ProductItemRole, "OWNER">;

export const ASSIGNABLE_PRODUCT_ROLES: readonly AssignableProductRole[] = ["CO_HOST", "EDITOR", "PEOPLE", "VIEWER"];

const ALL = ["details", "pricing", "syllabus", "people", "gifts", "affiliates", "reviews", "refunds", "team", "listings", "owner"] as const;

export const PRODUCT_ROLE_CAPS: Record<ProductItemRole, readonly string[]> = {
    OWNER: ALL,
    CO_HOST: ALL.filter((c) => c !== "owner" && c !== "refunds"),
    EDITOR: ["details", "pricing", "syllabus", "reviews"],
    PEOPLE: ["people", "gifts"],
    VIEWER: [],
};

/** The capabilities the panel lists, in order, with their message key. Syllabus only on a course. */
const DISPLAY_CAPS: ReadonlyArray<[cap: string, key: string, courseOnly?: boolean]> = [
    ["details", "capDetails"],
    ["pricing", "capPricing"],
    ["syllabus", "capSyllabus", true],
    ["reviews", "capReviews"],
    ["people", "capPeople"],
    ["gifts", "capGifts"],
    ["affiliates", "capAffiliates"],
    ["listings", "capListings"],
    ["team", "capTeam"],
    ["refunds", "capRefunds"],
];

/** A collaborator row's role: the server's `itemRole`, else derived from the stored role (older API). */
export function collaboratorItemRole(c: { userId: string; role?: string | null; itemRole?: string | null }, ownerId?: string | null): ProductItemRole {
    if (c.itemRole === "OWNER" || c.itemRole === "CO_HOST" || c.itemRole === "EDITOR" || c.itemRole === "PEOPLE" || c.itemRole === "VIEWER") {
        return c.itemRole;
    }
    if (c.role === "OWNER" || (ownerId && c.userId === ownerId)) return "OWNER";
    if (c.role === "EDITOR") return "EDITOR";
    if (c.role === "PEOPLE") return "PEOPLE";
    if (c.role === "VIEWER") return "VIEWER";
    return "CO_HOST";
}

const KEY: Record<ProductItemRole, string> = { OWNER: "Owner", CO_HOST: "CoHost", EDITOR: "Editor", PEOPLE: "People", VIEWER: "Viewer" };

/** "itemRoles.roleEditor", "itemRoles.subEditor", "itemRoles.toastNowEditor"… */
export function roleKey(prefix: string, role: ProductItemRole): string {
    return `itemRoles.${prefix}${KEY[role]}`;
}

type T = (k: string, v?: Record<string, string | number>) => string;

/** The four roles as options, worded for this kind of item. */
export function roleOptions(t: T, kind: "course" | "product", bodyPrefix: "body" | "card"): ItemRoleOption[] {
    return ASSIGNABLE_PRODUCT_ROLES.map((r) => ({ value: r, name: t(roleKey("role", r), { kind }), body: t(roleKey(bodyPrefix, r), { kind }) }));
}

/** What `role` can and cannot change, as display labels. */
export function capabilityLists(t: T, role: ProductItemRole, kind: "course" | "product"): { can: string[]; cannot: string[] } {
    const caps = new Set(PRODUCT_ROLE_CAPS[role]);
    const can: string[] = [];
    const cannot: string[] = [];
    for (const [cap, key, courseOnly] of DISPLAY_CAPS) {
        if (courseOnly && kind !== "course") continue;
        (caps.has(cap) ? can : cannot).push(t(`itemRoles.${key}`, { kind }));
    }
    return { can, cannot };
}
