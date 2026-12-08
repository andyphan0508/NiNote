/** Marks text kept in a constant and translated where it is shown (`t(label)`): the i18n test then requires its English entry. */
export const tk = <T extends string>(s: T): T => s;
