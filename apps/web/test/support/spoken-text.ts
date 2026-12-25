/** Matches the innermost `span` whose whole text is `text`, even when part of it is in bold. */
export function spokenText(text: string | RegExp) {
  return (_content: string, element: Element | null): boolean => {
    if (element?.tagName !== 'SPAN') return false;
    // Amounts carry non-breaking spaces; the default matchers of the library fold them as well.
    const content = element.textContent.replace(/\s+/g, ' ');
    return typeof text === 'string' ? content === text.replace(/\s+/g, ' ') : text.test(content);
  };
}
