import os
from datetime import date, datetime, timedelta
from decimal import Decimal

import click
from flask import Blueprint, Flask, jsonify, render_template, request
from flask.json.provider import DefaultJSONProvider
from flask_jwt_extended import JWTManager, create_access_token, get_jwt_identity, jwt_required
from mysql.connector import Error as MySQLError
from werkzeug.exceptions import HTTPException

from .entities import PERSONEL_ROLLERI
from .repository import close_database, database, db_config
from .services import OtelService, current_account, login, register, register_staff, user_info
from .validation import ApiError


api = Blueprint('api', __name__, url_prefix='/api')


class OtelJSONProvider(DefaultJSONProvider):
    @staticmethod
    def default(obj):
        if isinstance(obj, (date, datetime)):
            return obj.isoformat()
        if isinstance(obj, Decimal):
            return str(obj)
        return DefaultJSONProvider.default(obj)


def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError('JSON nesnesi gönderin.')
    return data


def result(data, status=200):
    return jsonify(data=data), status


def sign_in(user, status=200):
    token = create_access_token(identity=str(user.kullanici_id), additional_claims={'rol': user.rol})
    return result({'access_token': token, 'kullanici': user_info(user)}, status)


def service():
    db = database()
    return OtelService(db, current_account(db, get_jwt_identity()))


@api.post('/kayit')
def post_registration():
    return sign_in(register(database(), body()), 201)


@api.post('/giris')
def post_login():
    return sign_in(login(database(), body()))


@api.get('/ben')
@jwt_required()
def get_current_user():
    return result(user_info(service().user))


@api.route('/<resource>', methods=['GET', 'POST'])
@jwt_required()
def collection(resource):
    otel = service()
    if request.method in ('GET', 'HEAD'):
        return result(otel.list(resource))
    return result(otel.create(resource, body()), 201)


@api.route('/<resource>/<int:key>', methods=['GET', 'PUT', 'DELETE'])
@jwt_required()
def record(resource, key):
    otel = service()
    if request.method in ('GET', 'HEAD'):
        return result(otel.get(resource, key))
    if request.method == 'PUT':
        return result(otel.update(resource, key, body()))
    otel.delete(resource, key)
    return '', 204


@api.get('/bos-odalar')
@jwt_required()
def get_available_rooms():
    return result(service().available_rooms(request.args))


@api.get('/bugunku-hareketler')
@jwt_required()
def get_arrivals():
    return result(service().arrivals())


@api.get('/oda-durumlari')
@jwt_required()
def get_room_statuses():
    return result(service().room_statuses())


@api.get('/aylik-rapor')
@jwt_required()
def get_monthly_report():
    return result(service().report(request.args))


@api.post('/check-in')
@jwt_required()
def post_check_in():
    return result(service().check_in(body()), 201)


@api.get('/konaklamalar/<int:key>/tutar')
@jwt_required()
def get_stay_total(key):
    return result(service().total(key))


@api.post('/konaklamalar/<int:key>/check-out')
@jwt_required()
def post_check_out(key):
    return result(service().check_out(key, body()))


def create_app(config=None):
    app = Flask(__name__)
    app.json = OtelJSONProvider(app)
    app.config.from_mapping(
        JWT_SECRET_KEY=os.getenv('JWT_SECRET_KEY'),
        JWT_ACCESS_TOKEN_EXPIRES=timedelta(hours=2),
        MAX_CONTENT_LENGTH=64 * 1024,
    )
    if config:
        app.config.update(config)
    if len((app.config['JWT_SECRET_KEY'] or '').encode()) < 32:
        raise RuntimeError('JWT_SECRET_KEY en az 32 bayt olmalı.')
    if 'DATABASE' not in app.config:
        app.config['DATABASE'] = db_config()

    jwt = JWTManager(app)
    app.register_blueprint(api)
    app.teardown_appcontext(close_database)

    @app.get('/')
    def index():
        return render_template('index.html')

    @jwt.unauthorized_loader
    @jwt.invalid_token_loader
    def invalid_token(_reason):
        return jsonify(error='Geçerli bir oturum gerekli.'), 401

    @jwt.expired_token_loader
    def expired_token(_header, _claims):
        return jsonify(error='Oturum süresi doldu.'), 401

    @app.errorhandler(ApiError)
    def api_error(error):
        return jsonify(error=str(error)), error.status

    @app.errorhandler(MySQLError)
    def sql_error(error):
        if error.errno == 1644:
            return jsonify(error=error.msg), 409
        if error.errno in (1062, 1205, 1213, 1451, 1452):
            return jsonify(error='Kayıt başka bir işlem veya veri ile çakışıyor.'), 409
        if error.errno in (1048, 1264, 1265, 1292, 1366, 1406, 3819):
            return jsonify(error='Girilen veriler veritabanı kurallarına uymuyor.'), 400
        if error.errno in (1040, 1045, 1049, 2002, 2003, 2005, 2006, 2013):
            app.logger.error('MySQL bağlantı hatası (%s)', error.errno)
            return jsonify(error='Veritabanına bağlanılamadı.'), 503
        app.logger.error('MySQL hatası (%s)', error.errno)
        return jsonify(error='Veritabanı işlemi tamamlanamadı.'), 500

    @app.errorhandler(HTTPException)
    def http_error(error):
        if request.path == '/api' or request.path.startswith('/api/'):
            return jsonify(error=error.description), error.code
        return error

    @app.cli.command('personel-hesabi-olustur')
    @click.option('--kullanici-adi', prompt=True)
    @click.option('--rol', type=click.Choice(PERSONEL_ROLLERI), prompt=True)
    @click.option('--personel-id', type=click.IntRange(min=1), prompt=True)
    @click.password_option(confirmation_prompt=True)
    def staff_command(kullanici_adi, rol, personel_id, password):
        try:
            key = register_staff(database(), kullanici_adi, password, rol, personel_id)
        except ApiError as exc:
            raise click.ClickException(str(exc)) from exc
        except MySQLError as exc:
            raise click.ClickException(f'Personel hesabı açılamadı (MySQL {exc.errno}).') from exc
        click.echo(f'Kullanıcı oluşturuldu ({key}).')

    return app


if __name__ == '__main__':
    create_app().run()
