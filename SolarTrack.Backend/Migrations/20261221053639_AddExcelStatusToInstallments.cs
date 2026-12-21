using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SolarTrack.Backend.Migrations
{
    /// <inheritdoc />
    public partial class AddExcelStatusToInstallments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ExcelStatus",
                table: "installments",
                type: "nvarchar(max)",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ExcelStatus",
                table: "installments");
        }
    }
}
