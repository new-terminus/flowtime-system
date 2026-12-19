-- +goose Up
-- La interfaz solo está en español e inglés: los idiomas que ya no existen pasan a español
-- y la columna solo admite 'es' o 'en'.
UPDATE settings SET lang = 'es' WHERE lang NOT IN ('es', 'en');
ALTER TABLE settings DROP CONSTRAINT settings_lang_check;
ALTER TABLE settings ADD CONSTRAINT settings_lang_check CHECK (lang IN ('es', 'en'));

-- +goose Down
ALTER TABLE settings DROP CONSTRAINT settings_lang_check;
ALTER TABLE settings ADD CONSTRAINT settings_lang_check CHECK (lang IN ('es', 'en', 'pt', 'ca'));
