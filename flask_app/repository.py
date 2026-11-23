import os
from contextlib import contextmanager

import mysql.connector
from flask import current_app, g


def db_config():
    return {
        'host': os.getenv('DB_HOST', '127.0.0.1'),
        'port': int(os.getenv('DB_PORT', '3306')),
        'user': os.environ['DB_USER'],
        'password': os.getenv('DB_PASSWORD', ''),
        'database': os.getenv('DB_NAME', 'OtelYonetimDB'),
        'charset': 'utf8mb4',
        'connection_timeout': 5,
    }


def database():
    if 'db' not in g:
        g.db = Repository(mysql.connector.connect(**current_app.config['DATABASE']))
    return g.db


def close_database(_error=None):
    db = g.pop('db', None)
    if db is not None:
        db.connection.close()


class Repository:
    def __init__(self, connection):
        self.connection = connection

    @contextmanager
    def transaction(self):
        try:
            yield
            self.connection.commit()
        except Exception:
            self.connection.rollback()
            raise

    def query(self, sql, params=()):
        with self.connection.cursor(dictionary=True, buffered=True) as cursor:
            cursor.execute(sql, params)
            return cursor.fetchall()

    def one(self, sql, params=()):
        rows = self.query(sql, params)
        return rows[0] if rows else None

    def execute(self, sql, params=()):
        with self.connection.cursor() as cursor:
            cursor.execute(sql, params)
            return cursor.lastrowid

    def call(self, procedure, *args):
        params = ', '.join(['%s'] * len(args))
        results = []
        with self.connection.cursor(dictionary=True, buffered=True) as cursor:
            cursor.execute(f'CALL {procedure}({params})', args)
            while True:
                if cursor.with_rows:
                    results.append(cursor.fetchall())
                if not cursor.nextset():
                    return results[0] if results else []

    def list(self, resource, owner=None):
        sql = self.select(resource)
        params = ()
        if owner is not None:
            sql += ' WHERE kayit.misafir_id = %s'
            params = (owner,)
        return self.query(sql + f' ORDER BY kayit.`{resource.anahtar}` DESC', params)

    @staticmethod
    def select(resource):
        if resource.tablo in ('Rezervasyon', 'Konaklama'):
            return (
                f'SELECT kayit.*, oda.oda_numarasi, misafir.ad, misafir.soyad FROM `{resource.tablo}` AS kayit '
                'LEFT JOIN Oda AS oda ON oda.oda_id = kayit.oda_id '
                'JOIN Misafir AS misafir ON misafir.misafir_id = kayit.misafir_id'
            )
        return f'SELECT kayit.* FROM `{resource.tablo}` AS kayit'

    def get(self, resource, key, lock=False):
        select = f'SELECT kayit.* FROM `{resource.tablo}` AS kayit' if lock else self.select(resource)
        locking = ' FOR UPDATE' if lock else ''
        return self.one(
            f'{select} WHERE kayit.`{resource.anahtar}` = %s{locking}', (key,),
        )

    def insert(self, table, values):
        fields = ', '.join(f'`{field}`' for field in values)
        params = ', '.join(['%s'] * len(values))
        return self.execute(f'INSERT INTO `{table}` ({fields}) VALUES ({params})', tuple(values.values()))

    def update(self, resource, key, values):
        changes = ', '.join(f'`{field}` = %s' for field in values)
        self.execute(
            f'UPDATE `{resource.tablo}` SET {changes} WHERE `{resource.anahtar}` = %s',
            (*values.values(), key),
        )

    def delete(self, resource, key):
        self.execute(f'DELETE FROM `{resource.tablo}` WHERE `{resource.anahtar}` = %s', (key,))
