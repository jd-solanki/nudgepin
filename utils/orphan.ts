/** True in a page script that an extension reload left behind: Chrome takes its APIs and listeners away. */
export const isOrphan = () => !browser.runtime?.id
