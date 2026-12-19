package database

import "time"

type CredentialMeta struct {
	ID                    string
	Type                  string
	Role                  string
	ParentID              string
	EncryptedParentLabel  []byte
	EncryptedMainAccountID []byte
	EncryptedName         []byte
	EncryptedAccount      []byte
	EncryptedPassword     []byte
	EncryptedNotes        []byte
	EncryptedModelName    []byte
	EncryptedPhone        []byte
	EncryptedDocURL       []byte
	EncryptedCurlExample  []byte
	EncryptedLink         []byte
	CreatedAt             time.Time
	UpdatedAt             time.Time
}

func (d *DB) ensureCredentialsSchema() error {
	schema := `
	CREATE TABLE IF NOT EXISTS credentials (
		id TEXT PRIMARY KEY,
		type TEXT NOT NULL DEFAULT 'legacy',
		role TEXT NOT NULL DEFAULT '',
		parent_id TEXT NOT NULL DEFAULT '',
		encrypted_parent_label BLOB,
		encrypted_main_account_id BLOB,
		encrypted_name BLOB NOT NULL,
		encrypted_account BLOB NOT NULL,
		encrypted_password BLOB NOT NULL,
		encrypted_notes BLOB NOT NULL,
		encrypted_model_name BLOB,
		encrypted_phone BLOB,
		encrypted_doc_url BLOB,
		encrypted_curl_example BLOB,
		encrypted_link BLOB,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE INDEX IF NOT EXISTS idx_credentials_updated_at ON credentials(updated_at);
	`
	if _, err := d.db.Exec(schema); err != nil {
		return err
	}
	return d.ensureCredentialsColumns()
}

func (d *DB) ensureCredentialsColumns() error {
	for _, migration := range []struct {
		name, statement string
	}{
		{"type", `ALTER TABLE credentials ADD COLUMN type TEXT NOT NULL DEFAULT 'legacy'`},
		{"role", `ALTER TABLE credentials ADD COLUMN role TEXT NOT NULL DEFAULT ''`},
		{"parent_id", `ALTER TABLE credentials ADD COLUMN parent_id TEXT NOT NULL DEFAULT ''`},
		{"encrypted_parent_label", `ALTER TABLE credentials ADD COLUMN encrypted_parent_label BLOB`},
		{"encrypted_main_account_id", `ALTER TABLE credentials ADD COLUMN encrypted_main_account_id BLOB`},
		{"encrypted_model_name", `ALTER TABLE credentials ADD COLUMN encrypted_model_name BLOB`},
		{"encrypted_phone", `ALTER TABLE credentials ADD COLUMN encrypted_phone BLOB`},
		{"encrypted_doc_url", `ALTER TABLE credentials ADD COLUMN encrypted_doc_url BLOB`},
		{"encrypted_curl_example", `ALTER TABLE credentials ADD COLUMN encrypted_curl_example BLOB`},
		{"encrypted_link", `ALTER TABLE credentials ADD COLUMN encrypted_link BLOB`},
	} {
		if err := d.ensureColumn("credentials", migration.name, migration.statement); err != nil {
			return err
		}
	}
	_, err := d.db.Exec(`CREATE INDEX IF NOT EXISTS idx_credentials_parent_id ON credentials(parent_id)`)
	return err
}

func (d *DB) CreateCredential(cred *CredentialMeta) error {
	_, err := d.db.Exec(`
		INSERT INTO credentials (
			id, type, role, parent_id,
			encrypted_parent_label, encrypted_main_account_id,
			encrypted_name, encrypted_account, encrypted_password, encrypted_notes,
			encrypted_model_name, encrypted_phone, encrypted_doc_url, encrypted_curl_example, encrypted_link,
			created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, cred.ID, cred.Type, cred.Role, cred.ParentID,
		cred.EncryptedParentLabel, cred.EncryptedMainAccountID,
		cred.EncryptedName, cred.EncryptedAccount, cred.EncryptedPassword, cred.EncryptedNotes,
		cred.EncryptedModelName, cred.EncryptedPhone, cred.EncryptedDocURL, cred.EncryptedCurlExample, cred.EncryptedLink,
		cred.CreatedAt, cred.UpdatedAt)
	return err
}

func (d *DB) UpdateCredential(cred *CredentialMeta) error {
	_, err := d.db.Exec(`
		UPDATE credentials
		SET type = ?, role = ?, parent_id = ?, encrypted_parent_label = ?, encrypted_main_account_id = ?,
			encrypted_name = ?, encrypted_account = ?, encrypted_password = ?, encrypted_notes = ?,
			encrypted_model_name = ?, encrypted_phone = ?, encrypted_doc_url = ?, encrypted_curl_example = ?, encrypted_link = ?,
			updated_at = ?
		WHERE id = ?
	`, cred.Type, cred.Role, cred.ParentID,
		cred.EncryptedParentLabel, cred.EncryptedMainAccountID,
		cred.EncryptedName, cred.EncryptedAccount, cred.EncryptedPassword, cred.EncryptedNotes,
		cred.EncryptedModelName, cred.EncryptedPhone, cred.EncryptedDocURL, cred.EncryptedCurlExample, cred.EncryptedLink,
		cred.UpdatedAt, cred.ID)
	return err
}

func (d *DB) DeleteCredential(id string) error {
	if _, err := d.db.Exec(`DELETE FROM credentials WHERE parent_id = ?`, id); err != nil {
		return err
	}
	_, err := d.db.Exec(`DELETE FROM credentials WHERE id = ?`, id)
	return err
}

func scanCredential(scan func(dest ...any) error) (*CredentialMeta, error) {
	var cred CredentialMeta
	var createdAtAny any
	var updatedAtAny any
	if err := scan(
		&cred.ID,
		&cred.Type,
		&cred.Role,
		&cred.ParentID,
		&cred.EncryptedParentLabel,
		&cred.EncryptedMainAccountID,
		&cred.EncryptedName,
		&cred.EncryptedAccount,
		&cred.EncryptedPassword,
		&cred.EncryptedNotes,
		&cred.EncryptedModelName,
		&cred.EncryptedPhone,
		&cred.EncryptedDocURL,
		&cred.EncryptedCurlExample,
		&cred.EncryptedLink,
		&createdAtAny,
		&updatedAtAny,
	); err != nil {
		return nil, err
	}
	createdAt, err := parseSQLiteTime(createdAtAny)
	if err != nil {
		return nil, err
	}
	updatedAt, err := parseSQLiteTime(updatedAtAny)
	if err != nil {
		return nil, err
	}
	cred.CreatedAt = createdAt
	cred.UpdatedAt = updatedAt
	return &cred, nil
}

const credentialSelectColumns = `
	id, type, role, parent_id,
	encrypted_parent_label, encrypted_main_account_id,
	encrypted_name, encrypted_account, encrypted_password, encrypted_notes,
	encrypted_model_name, encrypted_phone, encrypted_doc_url, encrypted_curl_example, encrypted_link,
	created_at, updated_at
`

func (d *DB) GetCredential(id string) (*CredentialMeta, error) {
	row := d.db.QueryRow(`SELECT `+credentialSelectColumns+` FROM credentials WHERE id = ?`, id)
	return scanCredential(row.Scan)
}

func (d *DB) ListCredentials() ([]*CredentialMeta, error) {
	rows, err := d.db.Query(`
		SELECT ` + credentialSelectColumns + `
		FROM credentials
		ORDER BY updated_at DESC, id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	creds := make([]*CredentialMeta, 0)
	for rows.Next() {
		cred, err := scanCredential(rows.Scan)
		if err != nil {
			return nil, err
		}
		creds = append(creds, cred)
	}
	return creds, rows.Err()
}
