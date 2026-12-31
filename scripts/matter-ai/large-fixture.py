"""Write a synthetic, mixed 8,000-page PDF to stdout. Requires PyMuPDF."""
import sys
import fitz

with fitz.open() as pdf:
    for number in range(1, 8001):
        page = pdf.new_page(width=600, height=300)
        if number in (4, 22, 4000, 8000) or ("--dense" in sys.argv and number % 80 == 0):
            with fitz.open() as scan:
                source = scan.new_page(width=600, height=300)
                source.insert_text((50, 130), f"Witness statement page {number}", fontsize=28)
                page.insert_image(page.rect, stream=source.get_pixmap().tobytes("png"))
        else:
            page.insert_text((50, 130), f"Synthetic attendance page {number}", fontsize=20)
    sys.stdout.buffer.write(pdf.tobytes(deflate=True))
