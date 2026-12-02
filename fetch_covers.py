import os
import re
import time
import requests

BOOKS = [
    ("A Court of Mist and Fury", "Sarah J. Maas"),
    ("A Court of Thorns and Roses", "Sarah J. Maas"),
    ("A Court of Wings and Ruin", "Sarah J. Maas"),
    ("A Good Girl's Guide to Murder", "Holly Jackson"),
    ("A Long Petal of the Sea", "Isabel Allende"),
    ("A Series of Unfortunate Events", "Lemony Snicket"),
    ("Animal Farm", "George Orwell"),
    ("Anxious People", "Fredrik Backman"),
    ("Asura", "Anand Neelakantan"),
    ("Atomic Habits", "James Clear"),
    ("Babel", "R.F. Kuang"),
    ("Beach Read", "Emily Henry"),
    ("Beautiful World, Where Are You", "Sally Rooney"),
    ("Before the Coffee Gets Cold", "Toshikazu Kawaguchi"),
    ("Before We Say Goodbye", "Toshikazu Kawaguchi"),
    ("Before Your Memory Fades", "Toshikazu Kawaguchi"),
    ("Better Than the Movies", "Lynn Painter"),
    ("Bhagavad Gita", "Swami B.G. Narasingha"),
    ("Bhagawat", "Amar Chitra Katha"),
    ("Book Lovers", "Emily Henry"),
    ("Careering", "Daisy Buchanan"),
    ("Careless People", "Sarah Wynn-Williams"),
    ("Chandogya Upanishad", "Swami Lokeswarananda"),
    ("Check & Mate", "Ali Hazelwood"),
    ("Chronicles of Hanuman", "Shubha Vilas"),
    ("Circe", "Madeline Miller"),
    ("Cleopatra and Frankenstein", "Coco Mellors"),
    ("Convenience Store Woman", "Sayaka Murata"),
    ("Conversations on Love", "Natasha Lunn"),
    ("Conversations with Friends", "Sally Rooney"),
    ("Costume & Fashion", "Bronwyn Cosgrave"),
    ("Daisy Jones & The Six", "Taylor Jenkins Reid"),
    ("Dallergut Dream Department Store", "Lee Mi-ye"),
    ("Daydream", "Hannah Grace"),
    ("Days at the Morisaki Bookshop", "Satoshi Yagisawa"),
    ("Dead-End Memories", "Banana Yoshimoto"),
    ("Evenings and Weekends", "Oisín McKenna"),
    ("Everything I Know About Love", "Dolly Alderton"),
    ("Four Seasons in Japan", "Nick Bradley"),
    ("Fourth Wing", "Rebecca Yarros"),
    ("Funny Story", "Emily Henry"),
    ("Gayatri Mantra", "Om Swami"),
    ("Ghosts", "Dolly Alderton"),
    ("Good Material", "Dolly Alderton"),
    ("Happy Place", "Emily Henry"),
    ("Harry Potter and the Chamber of Secrets", "J.K. Rowling"),
    ("Harry Potter and the Deathly Hallows", "J.K. Rowling"),
    ("Harry Potter and the Goblet of Fire", "J.K. Rowling"),
    ("Harry Potter and the Half-Blood Prince", "J.K. Rowling"),
    ("Harry Potter and the Order of the Phoenix", "J.K. Rowling"),
    ("Harry Potter and the Philosopher's Stone", "J.K. Rowling"),
    ("Harry Potter and the Prisoner of Azkaban", "J.K. Rowling"),
    ("Haruki Murakami Manga Stories", "Haruki Murakami"),
    ("Heart Lamp", "Banu Mushtaq"),
    ("I Hope This Finds You Well", "Natalie Sue"),
    ("Icebreaker", "Hannah Grace"),
    ("If I Never Met You", "Mhairi McFarlane"),
    ("Intermezzo", "Sally Rooney"),
    ("Iron Flame", "Rebecca Yarros"),
    ("Jivan-Mukti-Viveka", "Swami Vidyaranya"),
    ("Just for the Summer", "Abby Jimenez"),
    ("Katabasis", "R.F. Kuang"),
    ("Kim Jiyoung, Born 1982", "Cho Nam-joo"),
    ("Kitchen", "Banana Yoshimoto"),
    ("Laughing Through Life", "Ruskin Bond"),
    ("Light on Life", "Hart deFouw"),
    ("Love on the Brain", "Ali Hazelwood"),
    ("Love, Theoretically", "Ali Hazelwood"),
    ("Mahagatha", "Satyarth Nayak"),
    ("Mahabharata", "Amar Chitra Katha"),
    ("Mahabharata", "DK"),
    ("Magnolia Parks", "Jessa Hastings"),
    ("Malibu Rising", "Taylor Jenkins Reid"),
    ("Metamorphosis", "Franz Kafka"),
    ("Mile High", "Liz Tomforde"),
    ("Miss Kim Knows", "Cho Nam-joo"),
    ("More Days at the Morisaki Bookshop", "Satoshi Yagisawa"),
    ("Nick & Charlie", "Alice Oseman"),
    ("Normal People", "Sally Rooney"),
    ("Not Another Love Song", "Julie Soto"),
    ("Olive", "Emma Gannon"),
    ("Only Time Will Tell", "Jeffrey Archer"),
    ("Orbital", "Samantha Harvey"),
    ("Pet Stories", "Enid Blyton"),
    ("Pineapple Street", "Jenny Jackson"),
    ("Powerless", "Lauren Roberts"),
    ("Practice Makes Perfect", "Sarah Adams"),
    ("Ramayana", "Amar Chitra Katha"),
    ("Red, White & Royal Blue", "Casey McQuiston"),
    ("River Stories", "Amar Chitra Katha"),
    ("Saptarshis", "Amar Chitra Katha"),
    ("Secrets to Fashion Drawing", "Celia Joicey"),
    ("Shakti", "Amar Chitra Katha"),
    ("Shiva Purana", "Amar Chitra Katha"),
    ("Shopaholic Takes Manhattan", "Sophie Kinsella"),
    ("Shopaholic Ties the Knot", "Sophie Kinsella"),
    ("Something Wilder", "Christina Lauren"),
    ("Stories of Creation", "Amar Chitra Katha"),
    ("Stories of Shiva", "Amar Chitra Katha"),
    ("Story of Hanuman", "Amar Chitra Katha"),
    ("Svetasvatara Upanishad", "Swami Lokeswarananda"),
    ("Taiwan Travelogue", "Yáng Shuāng-zǐ"),
    ("Tales from the Cafe", "Toshikazu Kawaguchi"),
    ("Tattvabodha", "Adi Shankaracharya"),
    ("The Authenticity Project", "Clare Pooley"),
    ("The Fine Print", "Lauren Asher"),
    ("The Forest of Enchantments", "Chitra Banerjee Divakaruni"),
    ("The Friend", "Sigrid Nunez"),
    ("The Gentleman from Peru", "André Aciman"),
    ("The Greatness of Saturn", "Robert E. Svoboda"),
    ("The Hating Game", "Sally Thorne"),
    ("The Healing Season of Pottery", "Yeon Somin"),
    ("The Hidden Power of Gayatri Mantra", "Om Swami"),
    ("The Housemaid", "Freida McFadden"),
    ("The Idiot", "Elif Batuman"),
    ("The Kamogawa Food Detectives", "Hisashi Kashiwai"),
    ("The Marigold Mind Laundry", "JunGeun Yun"),
    ("The Midnight Library", "Matt Haig"),
    ("The Nakano Thrift Shop", "Hiromi Kawakami"),
    ("The Old Man and the Sea", "Ernest Hemingway"),
    ("The Palace of Illusions", "Chitra Banerjee Divakaruni"),
    ("The Power of Buddhism", "The Dalai Lama"),
    ("The Rachel Incident", "Caroline O'Donoghue"),
    ("The Seven Husbands of Evelyn Hugo", "Taylor Jenkins Reid"),
    ("The Seven Year Slip", "Ashley Poston"),
    ("The Silence of the Girls", "Pat Barker"),
    ("The Song of Achilles", "Madeline Miller"),
    ("The Stationery Shop of Tehran", "Marjan Kamali"),
    ("The Unhoneymooners", "Christina Lauren"),
    ("The Vegetarian", "Han Kang"),
    ("The Vulnerables", "Sigrid Nunez"),
    ("The Wedding People", "Alison Espach"),
    ("This Winter", "Alice Oseman"),
    ("Tom Lake", "Ann Patchett"),
    ("Tomorrow, and Tomorrow, and Tomorrow", "Gabrielle Zevin"),
    ("Tripura Rahasya", "Swami Sri Ramanananda Saraswathi"),
    ("Twist: The Art of Loving Yourself", "Gianna Mago"),
    ("Twisted Love", "Ana Huang"),
    ("Unmind", "Siddharth Tripathi"),
    ("Vedanta: Book of Definitions", "Swami Tejomayananda"),
    ("Vishnu the Saviour", "Amar Chitra Katha"),
    ("We All Want Impossible Things", "Catherine Newman"),
    ("Welcome to the Hyunam-dong Bookshop", "Hwang Bo-reum"),
    ("What a Way to Go", "Bella Mackie"),
    ("What You Are Looking For Is in the Library", "Michiko Aoyama"),
    ("Wildfire", "Hannah Grace"),
    ("Winter in Sokcho", "Elisa Shua Dusapin"),
    ("Writers & Lovers", "Lily King"),
    ("Yellowface", "R.F. Kuang"),
    ("Yugandhar", "Shivaji Sawant"),
]

BASE_DIR = os.path.expanduser("~/Desktop/virtual-bookshelf-sun")
OUTPUT_DIR = os.path.join(BASE_DIR, "covers")
os.makedirs(OUTPUT_DIR, exist_ok=True)


def slugify(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")


def fetch_cover(title: str, author: str, index: int, total: int) -> bool:
    base_name = f"{slugify(title)}-{slugify(author)}"
    out_path = os.path.join(OUTPUT_DIR, f"{base_name}.jpg")

    if os.path.exists(out_path) and os.path.getsize(out_path) > 1000:
        print(f"[{index}/{total}] Already exists: {out_path}")
        return True

    params = {"title": title, "author": author, "limit": 5}
    headers = {"User-Agent": "VirtualBookshelfSunCoverFetcher/1.0"}

    try:
        resp = requests.get(
            "https://openlibrary.org/search.json",
            params=params,
            headers=headers,
            timeout=15,
        )
        resp.raise_for_status()
        docs = resp.json().get("docs", [])

        cover_id = None
        for doc in docs:
            if doc.get("cover_i"):
                cover_id = doc["cover_i"]
                break

        if not cover_id:
            resp = requests.get(
                "https://openlibrary.org/search.json",
                params={"title": title, "limit": 5},
                headers=headers,
                timeout=15,
            )
            resp.raise_for_status()
            for doc in resp.json().get("docs", []):
                if doc.get("cover_i"):
                    cover_id = doc["cover_i"]
                    break

        if not cover_id:
            print(f"[{index}/{total}] MISS: {title} — {author}")
            return False

        img_url = f"https://covers.openlibrary.org/b/id/{cover_id}-L.jpg"
        img_resp = requests.get(img_url, headers=headers, timeout=20)
        img_resp.raise_for_status()

        if len(img_resp.content) < 1500:
            print(f"[{index}/{total}] BLANK/MISS: {title} — {author}")
            return False

        with open(out_path, "wb") as f:
            f.write(img_resp.content)

        print(f"[{index}/{total}] SAVED: {out_path}")
        return True

    except Exception as exc:
        print(f"[{index}/{total}] ERROR ({title}): {exc}")
        return False


def main():
    total = len(BOOKS)
    missing = []
    saved_count = 0

    for idx, (title, author) in enumerate(BOOKS, start=1):
        ok = fetch_cover(title, author, idx, total)
        if ok:
            saved_count += 1
        else:
            missing.append((title, author))
        time.sleep(0.35)

    print("\n--- Summary ---")
    print(f"Folder: {BASE_DIR}")
    print(f"Total books: {total}")
    print(f"Available in covers/: {saved_count}")
    print(f"Missing ({len(missing)}):")
    for t, a in missing:
        print(f"  - {t} — {a}")


if __name__ == "__main__":
    main()