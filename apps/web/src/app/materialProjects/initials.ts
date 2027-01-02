/** Names are written «Surname Name»; the letters of the circle go «name, surname», as in the reference. */
export const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).reverse().map((part) => part.slice(0, 1).toUpperCase()).join('');
