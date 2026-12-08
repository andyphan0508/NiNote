import core from './en/core';
import docs from './en/docs';
import editor from './en/editor';
import misc from './en/misc';
import settings from './en/settings';
import views from './en/views';

/** English UI text, keyed by the Vietnamese source text. One file per area of the app; later files win on duplicates. */
const en: Record<string, string> = { ...core, ...views, ...docs, ...editor, ...misc, ...settings };
export default en;
