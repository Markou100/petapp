import '../../core/api_client.dart';

/// Something an owner wants for a pet: a brand, a product or a type of item.
class WishItem {
  final String id;
  final String kind;
  final String text;
  final String source;

  const WishItem({required this.id, required this.kind, required this.text, this.source = 'manual'});

  factory WishItem.fromJson(Map<String, dynamic> json) =>
      WishItem(id: json['id'], kind: json['kind'], text: json['text'], source: json['source'] ?? 'manual');

  /// Added by the app from a food reminder, not typed by the owner.
  bool get fromFood => source == 'food';
}

class OfferShop {
  final String name;
  final String? city;
  final String? address;
  final String? phone;

  const OfferShop({required this.name, this.city, this.address, this.phone});

  factory OfferShop.fromJson(Map<String, dynamic> json) =>
      OfferShop(name: json['name'] ?? '', city: json['city'], address: json['address'], phone: json['phone']);
}

class Offer {
  final String id;
  final String title;
  final String discount;
  final String endsOn;
  final String how;
  final List<String> forPets;
  final OfferShop shop;
  final String? linkUrl;
  final String? contactPhone;
  final String? couponCode;

  /// The code to show in the shop; only on the detail of an in-shop offer.
  final String? code;
  final bool codeUsed;

  const Offer({
    required this.id,
    required this.title,
    required this.discount,
    required this.endsOn,
    required this.how,
    required this.forPets,
    required this.shop,
    this.linkUrl,
    this.contactPhone,
    this.couponCode,
    this.code,
    this.codeUsed = false,
  });

  factory Offer.fromJson(Map<String, dynamic> json) => Offer(
        id: json['id'],
        title: json['title'] ?? '',
        discount: json['discount'] ?? '',
        endsOn: json['ends_on'] ?? '',
        how: json['how'] ?? 'in_shop',
        forPets: ((json['for_pets'] as List?) ?? const []).map((p) => '$p').toList(),
        shop: OfferShop.fromJson((json['shop'] as Map<String, dynamic>?) ?? const {}),
        linkUrl: json['link_url'],
        contactPhone: json['contact_phone'],
        couponCode: json['coupon_code'],
        code: json['code'],
        codeUsed: json['code_used'] == true,
      );

  /// The order link, only if it is a real https address.
  Uri? get orderLink {
    final uri = linkUrl == null ? null : Uri.tryParse(linkUrl!);
    return uri != null && uri.scheme == 'https' && uri.host.isNotEmpty ? uri : null;
  }
}

class OffersApi {
  static Future<List<WishItem>> wishes(String petId) async {
    final data = await ApiClient.get('/pets/$petId/wishes') as List;
    return data.map((w) => WishItem.fromJson(w as Map<String, dynamic>)).toList();
  }

  static Future<void> addWish(String petId, String kind, String text) =>
      ApiClient.post('/pets/$petId/wishes', {'kind': kind, 'text': text});

  static Future<void> deleteWish(String id) => ApiClient.delete('/wishes/$id');

  static Future<List<Offer>> offers() async {
    final data = await ApiClient.get('/offers') as List;
    return data.map((o) => Offer.fromJson(o as Map<String, dynamic>)).toList();
  }

  static Future<Offer> offer(String id) async => Offer.fromJson(await ApiClient.get('/offers/$id') as Map<String, dynamic>);

  static Future<void> tap(String id) => ApiClient.post('/offers/$id/tap', {});

  static Future<String> reach() async => (await ApiClient.get('/users/me/offer-reach') as Map<String, dynamic>)['reach'] ?? 'anywhere';

  static Future<String> setReach(String reach, {double? lat, double? lng}) async {
    final data = await ApiClient.put('/users/me/offer-reach', {
      'reach': reach,
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
    }) as Map<String, dynamic>;
    return data['reach'] ?? reach;
  }
}
