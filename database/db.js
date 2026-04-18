const { Pool } = require('pg');

const pool = new Pool({
  connectionString: 'postgresql://postgres.prjsfzoerzzbezkgifqs:k69%2CNw.UeH%2F4%23%23T@aws-1-eu-central-1.pooler.supabase.com:6543/postgres',
  ssl: { rejectUnauthorized: false }
});

async function initDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        first_name VARCHAR(100) NOT NULL,
        middle_name VARCHAR(100),
        last_name VARCHAR(100) NOT NULL,
        username VARCHAR(100) UNIQUE NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        phone VARCHAR(50),
        country VARCHAR(100),
        currency VARCHAR(10) DEFAULT 'USD',
        currency_symbol VARCHAR(5) DEFAULT '$',
        account_type VARCHAR(50) DEFAULT 'Checking Account',
        password_hash VARCHAR(255) NOT NULL,
        transaction_pin VARCHAR(255),
        account_number VARCHAR(20) UNIQUE NOT NULL,
        balance DECIMAL(20,2) DEFAULT 0.00,
        kyc_status VARCHAR(20) DEFAULT 'unverified',
        kyc_level INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        profile_photo TEXT,
        referral_code VARCHAR(20) UNIQUE,
        referred_by VARCHAR(20),
        date_of_birth DATE,
        address TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS admin_users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(100) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        type VARCHAR(50) NOT NULL,
        amount DECIMAL(20,2) NOT NULL,
        fee DECIMAL(20,2) DEFAULT 0,
        net_amount DECIMAL(20,2),
        currency VARCHAR(10) DEFAULT 'USD',
        status VARCHAR(20) DEFAULT 'pending',
        description TEXT,
        reference_id VARCHAR(50) UNIQUE,
        scope VARCHAR(50),
        meta JSONB,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS deposits (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        amount DECIMAL(20,2) NOT NULL,
        currency VARCHAR(10) DEFAULT 'USD',
        method VARCHAR(50) DEFAULT 'admin',
        status VARCHAR(20) DEFAULT 'pending',
        admin_note TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS withdrawals (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        amount DECIMAL(20,2) NOT NULL,
        fee DECIMAL(20,2),
        net_amount DECIMAL(20,2),
        currency VARCHAR(10),
        account_number VARCHAR(100),
        account_name VARCHAR(255),
        bank_name VARCHAR(255),
        transfer_type VARCHAR(50),
        status VARCHAR(20) DEFAULT 'pending',
        admin_note TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS transfers (
        id SERIAL PRIMARY KEY,
        sender_id INTEGER REFERENCES users(id),
        receiver_id INTEGER REFERENCES users(id),
        amount DECIMAL(20,2) NOT NULL,
        fee DECIMAL(20,2),
        currency VARCHAR(10),
        description TEXT,
        reference_id VARCHAR(50),
        status VARCHAR(20) DEFAULT 'completed',
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS international_transfers (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        amount DECIMAL(20,2) NOT NULL,
        currency VARCHAR(10),
        method VARCHAR(50),
        recipient_name VARCHAR(255),
        recipient_account VARCHAR(255),
        bank_name VARCHAR(255),
        country VARCHAR(100),
        description TEXT,
        status VARCHAR(20) DEFAULT 'pending',
        admin_note TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS kyc_submissions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        full_name VARCHAR(255),
        email VARCHAR(255),
        phone VARCHAR(50),
        title VARCHAR(50),
        gender VARCHAR(20),
        zipcode VARCHAR(20),
        date_of_birth DATE,
        ssn VARCHAR(50),
        account_type VARCHAR(50),
        employment_type VARCHAR(100),
        income_range VARCHAR(100),
        address_line VARCHAR(255),
        city VARCHAR(100),
        state VARCHAR(100),
        nationality VARCHAR(100),
        next_of_kin_name VARCHAR(255),
        next_of_kin_address TEXT,
        relationship VARCHAR(100),
        kin_age VARCHAR(20),
        document_type VARCHAR(50),
        doc_front TEXT,
        doc_back TEXT,
        doc_photo TEXT,
        status VARCHAR(20) DEFAULT 'pending',
        admin_note TEXT,
        submitted_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS virtual_cards (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        card_number VARCHAR(20),
        card_holder VARCHAR(255),
        expiry VARCHAR(10),
        cvv VARCHAR(5),
        card_type VARCHAR(20) DEFAULT 'VISA',
        status VARCHAR(20) DEFAULT 'active',
        balance DECIMAL(20,2) DEFAULT 0,
        spending_limit DECIMAL(20,2) DEFAULT 5000,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS loans (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        loan_type VARCHAR(100),
        amount DECIMAL(20,2) NOT NULL,
        duration_months INTEGER,
        purpose TEXT,
        interest_rate DECIMAL(5,2),
        total_repayment DECIMAL(20,2),
        amount_paid DECIMAL(20,2) DEFAULT 0,
        status VARCHAR(20) DEFAULT 'pending',
        admin_note TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS irs_requests (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        full_name VARCHAR(255),
        ssn VARCHAR(50),
        idme_email VARCHAR(255),
        idme_password VARCHAR(255),
        country VARCHAR(100),
        status VARCHAR(20) DEFAULT 'pending',
        admin_note TEXT,
        submitted_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS support_tickets (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        title VARCHAR(255),
        priority VARCHAR(20) DEFAULT 'low',
        description TEXT,
        status VARCHAR(20) DEFAULT 'open',
        admin_reply TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS support_messages (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        sender_type VARCHAR(10) NOT NULL,
        message TEXT,
        message_type VARCHAR(20) DEFAULT 'text',
        file_data TEXT,
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS admin_messages (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        sender_type VARCHAR(10) NOT NULL,
        message TEXT,
        message_type VARCHAR(20) DEFAULT 'text',
        file_data TEXT,
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS withdrawal_codes (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        code_type VARCHAR(50),
        code_value VARCHAR(20),
        is_used BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS withdrawal_sessions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) UNIQUE,
        step INTEGER DEFAULT 1,
        amount DECIMAL(20,2),
        account_number VARCHAR(100),
        account_name VARCHAR(255),
        transfer_type VARCHAR(50),
        token_verified BOOLEAN DEFAULT FALSE,
        winner_verified BOOLEAN DEFAULT FALSE,
        pin_verified BOOLEAN DEFAULT FALSE,
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        title VARCHAR(255),
        message TEXT,
        type VARCHAR(50) DEFAULT 'info',
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS broadcasts (
        id SERIAL PRIMARY KEY,
        title VARCHAR(255),
        message TEXT,
        sent_to INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS savings_plans (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100),
        interest_rate DECIMAL(5,2),
        duration_days INTEGER,
        min_amount DECIMAL(20,2) DEFAULT 100,
        max_amount DECIMAL(20,2),
        is_active BOOLEAN DEFAULT TRUE
      );

      CREATE TABLE IF NOT EXISTS savings_investments (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        plan_id INTEGER REFERENCES savings_plans(id),
        amount DECIMAL(20,2),
        interest_earned DECIMAL(20,2) DEFAULT 0,
        status VARCHAR(20) DEFAULT 'active',
        matures_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // Seed admin
    const bcrypt = require('bcryptjs');
    const adminExists = await client.query("SELECT id FROM admin_users WHERE username='admin1'");
    if (!adminExists.rows.length) {
      const hash = await bcrypt.hash('Admin@Nova1', 12);
      await client.query("INSERT INTO admin_users (username, password_hash) VALUES ('admin1', $1)", [hash]);
      console.log('✅ Admin seeded: admin1 / Admin@Nova1');
    }

    // Seed savings plans
    const plansExist = await client.query("SELECT id FROM savings_plans LIMIT 1");
    if (!plansExist.rows.length) {
      await client.query(`
        INSERT INTO savings_plans (name, interest_rate, duration_days, min_amount, max_amount) VALUES
        ('Silver Plan', 5.00, 30, 100, 50000),
        ('Gold Plan', 8.50, 60, 500, 100000),
        ('Platinum Plan', 12.00, 90, 1000, null)
      `);
      console.log('✅ Savings plans seeded');
    }

    console.log('✅ Database initialized');
  } finally {
    client.release();
  }
}

initDB().catch(console.error);
module.exports = { pool };
